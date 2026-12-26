"""Network-disabled Docker fixture for website state in the stock Chrome profile."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from runpy import run_path
import sys
from threading import Thread
from urllib.parse import urlsplit


class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        session = 'harness_fixture=1' in self.headers.get('Cookie', '').split('; ')
        if self.path in ('/enroll', '/expire'):
            age = '86400' if self.path == '/enroll' else '0'
            self.send_response(303)
            self.send_header('Set-Cookie', f'harness_fixture=1; Max-Age={age}; Path=/; HttpOnly')
            self.send_header('Location', '/check')
        elif self.path == '/check':
            self.send_response(302)
            self.send_header('Location', '/session' if session else '/sign-in')
        else:
            self.send_response(200)
            self.send_header('Content-Type', 'text/html')
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        if self.path in ('/session', '/sign-in'):
            state = 'Signed in' if session else 'Sign-in required'
            self.wfile.write(f"""<!doctype html><meta charset="utf-8">
                <style>body {{font:20px sans-serif;margin:48px;color:#163042}}
                strong {{background:#ffdf99;padding:6px}} h1 {{font-size:32px}}</style>
                <strong>MOCK</strong><h1>{state}</h1>
                <p>Offline Chrome session test</p>
                <script>document.fonts.ready.then(() => requestAnimationFrame(() =>
                  requestAnimationFrame(() => document.title = 'MOCK {state}')))</script>""".encode())

    def log_message(self, *_args):
        pass


def classify(url):
    parsed = urlsplit(url)
    if parsed.netloc == '127.0.0.1:18765':
        return {'/session': 'ready', '/sign-in': 'reauth-required'}.get(parsed.path, 'unknown')
    return 'unknown'


def check_fixture(phase, probe):
    base = 'http://127.0.0.1:18765'
    with ThreadingHTTPServer(('127.0.0.1', 18765), Fixture) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            print(probe(f'{base}/check', classify))
            if phase == 'read':
                return
            print(probe(f'{base}/{"enroll" if phase == "enroll" else "expire"}', classify))
        finally:
            server.shutdown()
            thread.join()
    if phase == 'restart':
        print(probe(f'{base}/check', classify, timeout=3))


health = run_path('/opt/browser/protected-chrome-health.py')
def verify_startup(snapshot):
    from types import SimpleNamespace

    # Chrome can register with AT-SPI before exposing its original window.
    frames = iter([[], [None], ['original']])
    app = SimpleNamespace(
        get_process_id=lambda: 42,
        get_child_count=lambda: len(current),
        get_child_at_index=lambda index: current[index],
    )
    desktop = SimpleNamespace(get_child_count=lambda: 1, get_child_at_index=lambda _: app)

    def poll(_):
        nonlocal current
        current = next(frames)
        return desktop

    current = []
    assert snapshot(SimpleNamespace(get_desktop=poll), 42) == (app, {'original'})


def verify_closing(windows):
    from subprocess import CalledProcessError

    def ask(*args):
        if args[0] == '-root':
            return f'_NET_CLIENT_LIST(WINDOW): window id # {", ".join(lists.pop(0) if len(lists) > 1 else lists[0])}'
        if args[1] == '0x2':
            raise CalledProcessError(1, 'xprop')
        return '_NET_WM_PID(CARDINAL) = 42'

    space, real = windows.__globals__, windows.__globals__['xprop']
    space['xprop'] = ask
    try:
        # The second window closes after it was listed, and the window manager notices a little later.
        lists = [['0x1', '0x2'], ['0x1', '0x2'], ['0x1']]
        assert windows(42) == {'0x1'}
        # A window that stays but does not answer is never taken for a closed one.
        lists = [['0x1', '0x2']]
        try:
            windows(42)
        except CalledProcessError:
            return
        raise AssertionError('A silent window was ignored')
    finally:
        space['xprop'] = real


verify_startup(health['browser_snapshot'])
verify_closing(health['chrome_windows'])
classify_google = health['classify_google']
assert classify_google('https://myaccount.google.com/u/0/security') == 'ready'
assert classify_google('https://myaccount.google.com/intro/security') == 'reauth-required'
assert classify_google('https://accounts.google.com/v3/signin/identifier') == 'reauth-required'
assert classify_google('https://myaccount.google.com.evil.example/security') == 'unknown'
assert classify_google('https://myaccount.google.com/other') == 'unknown'
assert classify_google('chrome-error://chromewebdata/') == 'unknown'
check_fixture(sys.argv[1], health['probe'])
