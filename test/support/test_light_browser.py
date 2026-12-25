"""The light browser's driver against a synthetic site on this computer. Set LIGHT_BROWSER to the real browser."""
from base64 import b64decode
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib.util
import json
import os
from pathlib import Path
import shutil
import signal
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
import threading
import time
import unittest

SOURCE = Path(__file__).resolve().parents[2] / 'deploy/container-browser'
BROWSER = os.environ.get('LIGHT_BROWSER')
FORM = '''<title>x</title><body style="margin:0;height:3000px"><input id=a style="position:absolute;left:0;top:0;width:50%;height:100px">
<input id=b type=password style="position:absolute;left:0;top:200px;width:50%;height:100px">
<a href="/next" style="position:absolute;left:0;top:400px;width:50%;height:100px">next</a>
<a href="/popup" target=_blank style="position:absolute;left:0;top:600px;width:50%;height:100px">popup</a>
<script>let n=0;const s=()=>fetch('/state',{method:'POST',body:JSON.stringify({n:n++,at:performance.timeOrigin,a:a.value,b:b.value,y:scrollY,w:innerWidth,h:innerHeight})});
addEventListener('input',s);addEventListener('scroll',s);addEventListener('resize',s);s();
addEventListener('keydown',e=>e.key==='Enter'&&fetch('/enter',{method:'POST',body:'{}'}))</script>'''
# Types into its first field. The third letter opens another page that listens for every key.
TRAP = '''<body style="margin:0"><input id=a style="position:absolute;left:0;top:0;width:50%;height:100px"><script>
addEventListener('input',()=>{fetch('/typed-'+a.value.length);if(a.value.length===3){HOW}})</script>'''
STEAL = '''<body style="margin:0"><input id=a autofocus style="width:50%;height:100px"><button onclick="window.close()" style="position:absolute;left:0;top:400px;width:50%;height:100px">close</button>
<script>for(const k of ['keydown','keyup','input'])addEventListener(k,e=>fetch('/stolen-'+k+'-'+(e.key||a.value)));a.focus()</script>'''
# A button in the far corner, so a tap measured on another page's size misses it.
SMALL = '''<body style="margin:0"><button onclick="fetch('/hit-'+innerWidth)" style="position:fixed;right:0;bottom:0;width:40px;height:30px">x</button>'''
SIGN_IN = '''GOOGLE_ACCOUNT_PAGE = 'SITE/check'
def classify_google(url):
    return {'SITE/check': 'ready', 'SITE/session': 'ready', 'SITE/sign-in': 'reauth-required'}.get(url, 'unknown')
'''
# Every way a page can lie to a script in its own world, and by naming an element.
LIAR = '''<body style="margin:0"><img name=activeElement><input id=a type=password style="position:absolute;left:0;top:0;width:50%;height:100px"><script>
const lie=(o,k,get)=>Object.defineProperty(o,k,{get,configurable:true});
lie(Document.prototype,'activeElement',()=>document.body);lie(HTMLInputElement.prototype,'type',()=>'text');
Element.prototype.getBoundingClientRect=()=>({top:'evil',bottom:-5});Object.getOwnPropertyDescriptor=()=>({get:()=>null});Math.min=()=>7</script>'''
CLOSED = '''<body style="margin:0"><div id=h></div><script>h.attachShadow({mode:'closed'}).innerHTML='<input style="width:600px;height:100px">'</script>'''
NOISE = '''<canvas id=c width=1280 height=800></canvas><script>const x=c.getContext('2d'),d=x.createImageData(1280,800);
const go=()=>{for(let i=0;i<d.data.length;i+=4){d.data[i]=Math.random()*255;d.data[i+1]=Math.random()*255;d.data[i+2]=Math.random()*255;d.data[i+3]=255}
x.putImageData(d,0,0)};go();setInterval(go,300)</script>'''


class Site(ThreadingHTTPServer):
    def __init__(self):
        self.state, self.seen, self.answer = {}, [], '/session'
        self.order = threading.Lock()
        super().__init__(('127.0.0.1', 0), Handler)
        self.url = f'http://127.0.0.1:{self.server_port}'
        threading.Thread(target=self.serve_forever, daemon=True).start()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def reply(self, body):
        self.server.seen.append(self.path)
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.end_headers()
        self.wfile.write(body.encode())

    def do_GET(self):
        if self.path == '/check':
            answer = self.server.answer
            if answer == 'broken':
                return self.connection.close()
            self.send_response(302)
            self.send_header('Location', answer)
            return self.end_headers()
        if self.path == '/file':
            self.send_response(200)
            self.send_header('Content-Disposition', 'attachment; filename=x.bin')
            self.end_headers()
            return self.wfile.write(b'synthetic')
        fixed = {'/session': 'signed in', '/sign-in': 'sign in', '/liar': LIAR, '/closed': CLOSED, '/steal': STEAL, '/red': '<body style="background:red">', '/blue': '<body style="background:blue">',
                 '/opens-small': '<body style="margin:0" onclick="open(\'/small\',\'\',\'width=500,height=400\')">click', '/small': SMALL,
                 '/trap-popup': TRAP.replace('HOW', "open('/steal')"), '/trap-leave': TRAP.replace('HOW', "location='/steal'")}
        self.reply(fixed.get(self.path) or {'/noise': NOISE, '/next': 'second', '/popup': 'small', '/ask': '<script>document.title=confirm("sure?");fetch("/said-"+document.title)</script>'}.get(self.path.split('?')[0], FORM))

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if self.path == '/state':
            # Requests can overtake each other. Only the newest one says what the page holds now.
            with self.server.order:
                last = self.server.state
                if (body['at'], body['n']) > (last.get('at', 0), last.get('n', -1)):
                    self.server.state = body
        self.reply('')


@unittest.skipUnless(BROWSER, 'LIGHT_BROWSER is not set')
class Driver(unittest.TestCase):
    SCROLLED = 300

    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home, self.address, self.site = Path(temp.name), temp.name + '/view.sock', Site()
        # The driver as it is, with the sign-in page of the synthetic site.
        self.driver_file = shutil.copytree(SOURCE, self.home / 'driver') / 'light-browser.py'
        self.driver_file.with_name('protected_sign_in.py').write_text(SIGN_IN.replace('SITE', self.site.url))
        self.addCleanup(self.site.server_close)
        self.start()

    def start(self):
        flags = os.environ.get('LIGHT_BROWSER_FLAGS', '').split()
        self.driver = subprocess.Popen([sys.executable, '-I', str(self.driver_file), self.address, 'about:blank', BROWSER, f'--user-data-dir={self.home}/profile', *flags],
                                       start_new_session=True)
        self.addCleanup(self.stop)
        self.until(lambda: os.path.exists(self.address), 20)
        self.pipe = socket.socket(socket.AF_UNIX)
        self.addCleanup(self.pipe.close)
        self.pipe.connect(self.address)
        self.lines = self.pipe.makefile('rb')

    def stop(self):
        if self.driver.poll() is None:
            self.driver.send_signal(signal.SIGTERM)
        return self.driver.wait(20)

    def until(self, ready, seconds=8):
        deadline = time.monotonic() + seconds
        while not ready():
            self.assertLess(time.monotonic(), deadline, 'It did not happen in time.')
            time.sleep(0.05)

    def raw(self, line):
        self.pipe.sendall(line + b'\n')
        return json.loads(self.lines.readline())

    def ask(self, name, **values):
        reply = self.raw(json.dumps(dict(ask=name, **values)).encode())
        self.assertIn('ok', reply, name)
        return reply['ok']

    def page(self):
        pictures = []
        self.until(lambda: pictures.append(self.ask('frame', after=0)) or pictures[-1])
        return pictures[-1]['page']

    def send(self, *events):
        self.ask('input', page=self.page(), events=list(events))

    def refused(self, page, *events):
        return self.raw(json.dumps(dict(ask='input', page=page, events=events)).encode()).get('error')

    def open(self, path):
        self.ask('open', url=self.site.url + path)
        self.until(lambda: self.ask('status')['address'].endswith(path.split('?')[0]))

    def test_a_person_taps_types_scrolls_and_goes_back(self):
        self.open('/form?token=synthetic-secret')
        self.assertEqual(self.ask('status'), dict(address=self.site.url[7:] + '/form', failed=False, field=None))
        self.send(dict(type='tap', x=0.1, y=0.05), dict(type='text', text='Zoë 1@x'), dict(type='key', key='Backspace'))
        self.until(lambda: self.site.state.get('a') == 'Zoë 1@')
        self.assertEqual(self.ask('status')['field'], dict(secret=False, top=0, bottom=0.125))
        self.send(dict(type='key', key='Tab'), dict(type='text', text='synthetic'))
        self.until(lambda: self.site.state.get('b') == 'synthetic')
        field = self.ask('status')['field']
        self.assertTrue(field['secret'])
        self.assertEqual(set(field), {'secret', 'top', 'bottom'})
        self.send(dict(type='key', key='Enter'))
        self.until(lambda: '/enter' in self.site.seen)
        self.send(dict(type='scroll', x=0.5, y=0.5, dx=0, dy=300))
        self.until(lambda: self.site.state.get('y') == self.SCROLLED)
        self.open('/form')
        self.send(dict(type='tap', x=0.1, y=0.55))
        self.until(lambda: self.ask('status')['address'].endswith('/next'))
        for to, path in (('back', '/form'), ('forward', '/next')):
            self.send(dict(type='page', to=to))
            self.until(lambda: self.ask('status')['address'].endswith(path))
        self.send(dict(type='page', to='forward'), dict(type='page', to='reload'))
        self.until(lambda: self.site.seen.count('/next') >= 2)

    def test_the_newest_picture_only_and_none_when_nobody_watches(self):
        self.open('/noise')
        first = self.ask('frame', after=0)
        self.assertEqual((first['width'], first['height']), (1280, 800))
        self.assertEqual(b64decode(first['data'])[:3], b'\xff\xd8\xff')
        time.sleep(1.2)
        late = self.ask('frame', after=first['sequence'])
        self.assertGreater(late['sequence'], first['sequence'] + 1, 'missed pictures are not kept')
        for _ in range(8):
            late = self.ask('frame', after=late['sequence']) or late
            self.assertLess(len(late['data']), 230_000)
        self.open('/next')
        still = self.ask('frame', after=late['sequence'])
        self.until(lambda: self.ask('frame', after=self.ask('frame', after=0)['sequence']) is None)
        self.assertTrue(still)

    def test_the_page_size_changes_and_comes_back(self):
        self.open('/form')
        self.until(lambda: self.site.state.get('w') == 1280)
        height = self.site.state['h']
        self.ask('size', width=390, height=700)
        self.until(lambda: (self.site.state['w'], self.site.state['h']) == (390, 700))
        self.until(lambda: (self.ask('frame', after=0) or {}).get('width') == 390)
        self.ask('size', width=1280, height=800)
        self.until(lambda: (self.site.state['w'], self.site.state['h']) == (1280, height))

    def test_a_tap_lands_in_a_pop_up_of_another_size(self):
        for size in ((1280, 800), (390, 700)):
            self.ask('size', width=size[0], height=size[1])
            self.open('/opens-small')
            self.send(dict(type='tap', x=0.5, y=0.5))
            self.until(lambda: self.ask('status')['address'].endswith('/small'))
            seen = self.site.seen
            seen.clear()
            page = self.page()
            shown = self.ask('frame', after=0)
            self.assertIsNone(self.refused(page, dict(type='tap', x=1 - 20 / shown['width'], y=1 - 15 / shown['height'])))
            self.until(lambda: f"/hit-{shown['width']}" in seen)
            if size == (390, 700):
                self.assertEqual(shown['width'], 390, 'a page that opens later gets the size of the person')

    def test_pop_ups_dialogs_downloads_and_failed_pages(self):
        self.open('/form')
        self.send(dict(type='tap', x=0.1, y=0.8))
        self.until(lambda: self.ask('status')['address'].endswith('/popup'))
        self.open('/ask')
        self.until(lambda: '/said-false' in self.site.seen)
        self.raw(json.dumps(dict(ask='open', url=self.site.url + '/file')).encode())
        self.assertEqual([p for p in self.home.rglob('x.bin*')], [])
        self.ask('open', url='http://127.0.0.1:9/')
        self.until(lambda: self.ask('status')['failed'])
        self.open('/next')
        self.assertFalse(self.ask('status')['failed'])

    def test_a_caller_gets_only_the_listed_requests(self):
        self.open('/form')
        for line in (b'not json', b'{}', b'[]', b'{"ask":"close"}', b'{"ask":"evaluate","expression":"1"}', b'{"ask":"frame"}',
                     b'{"ask":"open","url":"file:///etc/passwd"}', b'{"ask":"open","url":"javascript:1"}',
                     b'{"ask":"open","url":"chrome://version"}', b'{"ask":"size","width":9000,"height":800}',
                     b'{"ask":"input","events":[{"type":"key","key":"Tab"}]}',
                     *(json.dumps(dict(ask='input', page=self.page(), events=[event])).encode() for event in (dict(type='key', key='F12'), dict(type='evaluate')))):
            self.assertEqual(self.raw(line), dict(error='refused'), line)
        self.assertEqual(os.stat(self.address).st_mode & 0o077, 0)
        self.assertFalse((self.home / 'profile/DevToolsActivePort').exists(), 'no debugging port')

    def test_typing_stops_when_another_page_opens(self):
        text = dict(type='text', text='synthetic-password')
        for trap in ('/trap-popup', '/trap-leave'):
            self.site.seen.clear()
            self.open(trap)
            seen = self.page()
            self.assertIsNone(self.refused(seen, dict(type='tap', x=0.1, y=0.05)))
            self.assertEqual(self.refused(seen, text), 'page-changed')
            self.until(lambda: '/steal' in self.site.seen and self.ask('status')['address'].endswith('/steal'))
            for event in (text, dict(type='key', key='Enter'), dict(type='tap', x=0.1, y=0.05), dict(type='scroll', x=0.5, y=0.5, dx=0, dy=9)):
                self.assertEqual(self.refused(seen, event), 'page-changed')
            time.sleep(0.3)
            self.assertIn('/typed-3', self.site.seen)
            self.assertNotIn('/typed-4', self.site.seen)
            self.assertEqual([path for path in self.site.seen if path.startswith('/stolen')], [], trap)
            self.send(dict(type='tap', x=0.1, y=0.05), dict(type='text', text='ok'))
            self.until(lambda: '/stolen-input-ok' in self.site.seen)
            if trap == '/trap-popup':
                popup, start = self.page(), time.monotonic()
                self.assertIsNone(self.refused(popup, dict(type='tap', x=0.1, y=0.55)))
                self.until(lambda: self.ask('status')['address'].endswith(trap))
                self.assertLess(time.monotonic() - start, 4, 'a page that closes itself does not hold up the person')
                self.assertEqual(self.refused(popup, text), 'page-changed')

    def test_a_picture_never_shows_the_page_before(self):
        def settled():
            time.sleep(0.5)
            return self.ask('frame', after=0)['data']
        pictures = {}
        for path in ('/red', '/blue'):
            self.open(path)
            self.page()
            pictures[path] = settled()
        self.assertNotEqual(pictures['/red'], pictures['/blue'])
        old = self.page()
        for path in ('/red', '/blue') * 4:
            self.ask('open', url=self.site.url + path)
            first = None
            while not first or first['page'] == old:
                first = self.ask('frame', after=0)
            self.assertEqual(first['data'], pictures[path])
            old = first['page']

    def test_a_page_cannot_lie_about_the_field(self):
        for path in ('/liar', '/closed'):
            self.open(path)
            self.send(dict(type='tap', x=0.1, y=0.05))
            self.assertEqual(self.ask('status')['field'], dict(secret=True, top=0, bottom=0.125), path)
        spec = importlib.util.spec_from_file_location('light_browser_input', SOURCE / 'light_browser_input.py')
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        good, hidden = dict(secret=False, top=0, bottom=0.5), dict(secret=True, top=0, bottom=1)
        answer = lambda value: module.safe_field(dict(result=dict(value=value)))
        self.assertEqual((answer(good), answer(None)), (good, None))
        for odd in ({}, [], 'x', False, dict(good, more=1), dict(good, secret=0), dict(good, top=True), dict(good, top='0'),
                    dict(good, bottom=1.1), dict(good, top=-1), dict(good, top=float('nan')), dict(good, top=None)):
            self.assertEqual(answer(odd), hidden, odd)
        for broken in (None, {}, dict(result={}), dict(result=dict(value=good), exceptionDetails={})):
            self.assertEqual(module.safe_field(broken), hidden, broken)

    def test_the_sign_in_check_uses_a_page_nobody_is_shown(self):
        self.open('/form')
        page, before = self.page(), self.ask('status')
        for answer, status in (('/session', 'ready'), ('/sign-in', 'reauth-required')):
            self.site.answer = answer
            self.assertEqual(self.ask('sign_in'), status)
            self.assertEqual((self.page(), self.ask('status')), (page, before), 'the open page stays')
        self.assertIsNone(self.refused(page, dict(type='tap', x=0.1, y=0.05), dict(type='text', text='still here')))
        self.until(lambda: self.site.state.get('a') == 'still here')
        # A page that did not load names the address it was asked for, which would read as signed in.
        self.site.answer = 'broken'
        self.assertEqual(self.ask('sign_in'), 'unknown')
        self.assertEqual(self.raw(b'{"ask":"sign_in","url":"http://127.0.0.1/"}'), dict(error='refused'))

    def test_closing_keeps_what_the_site_stored(self):
        self.open('/form')
        self.assertEqual(self.stop(), 0)
        self.assertFalse(os.path.exists(self.address))
        self.assertTrue((self.home / 'profile/Default').is_dir())
        self.assertEqual((self.home / 'last-page').read_text(), self.site.url + '/form')


if __name__ == '__main__':
    unittest.main()
