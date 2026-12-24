"""Runs the light browser over a private pipe and answers a fixed list of requests on a private socket.

There is no debugging port, and a caller can never send a browser command of its own. One JSON line in, one out.
"""
import json
import os
from pathlib import Path
import signal
from socketserver import StreamRequestHandler, ThreadingMixIn, UnixStreamServer
import subprocess
import sys
import threading
import time
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).parent))
sys.dont_write_bytecode = True
from light_browser_input import FIELD, KEYS, key_events, tap_events  # noqa: E402

PAGE = (1280, 800)
# One picture must fit in one sealed packet of 256 KB, base64 included.
PICTURE_LIMIT = 170_000
QUALITIES = (70, 45, 25, 10)
WATCH_SECONDS = 5


def require(condition):
    if not condition:
        raise ValueError('Refused')


class Pipe:
    """The browser's own command channel. Only this process holds its two ends."""

    def __init__(self, command, on_event):
        commands, self.write_end = os.pipe()
        self.read_end, replies = os.pipe()

        def inherit():
            # Move both ends clear of 3 and 4 first, so neither overwrites the other.
            ends = os.dup(commands), os.dup(replies)
            spare = [os.dup2(end, 20 + n, inheritable=False) for n, end in enumerate(ends)]
            os.dup2(spare[0], 3)
            os.dup2(spare[1], 4)
        self.process = subprocess.Popen(command, preexec_fn=inherit, close_fds=False,
                                        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        os.close(commands)
        os.close(replies)
        self.on_event, self.lock, self.last, self.waiting = on_event, threading.Lock(), 0, {}
        threading.Thread(target=self.listen, daemon=True).start()

    def post(self, method, params=None, session=None, waiter=None):
        with self.lock:
            self.last += 1
            if waiter is not None:
                self.waiting[self.last] = waiter
            message = dict(id=self.last, method=method, params=params or {})
            if session:
                message['sessionId'] = session
            data = json.dumps(message).encode() + b'\0'
            while data:
                data = data[os.write(self.write_end, data):]

    def call(self, method, params=None, session=None, timeout=8):
        waiter = dict(done=threading.Event())
        self.post(method, params, session, waiter)
        require(waiter['done'].wait(timeout) and 'result' in waiter)
        return waiter['result']

    def listen(self):
        buffer = b''
        while chunk := os.read(self.read_end, 1 << 20):
            *messages, buffer = (buffer + chunk).split(b'\0')
            for message in map(json.loads, messages):
                if 'id' not in message:
                    self.on_event(message['method'], message.get('params', {}), message.get('sessionId'))
                elif waiter := self.waiting.pop(message['id'], None):
                    waiter.update({k: message[k] for k in ('result',) if k in message})
                    waiter['done'].set()


class Browser:
    def __init__(self, command):
        self.changed = threading.Condition()
        self.typing = threading.Lock()
        self.pages, self.address, self.failed = {}, {}, set()
        self.sequence, self.picture, self.quality = 0, None, 0
        self.size, self.watched, self.casting = PAGE, 0, None
        self.pipe = Pipe(command, self.event)
        self.pipe.call('Browser.setDownloadBehavior', dict(behavior='deny'))
        self.pipe.call('Target.setAutoAttach', dict(autoAttach=True, waitForDebuggerOnStart=False, flatten=True))
        self.pipe.call('Target.setDiscoverTargets', dict(discover=True))
        with self.changed:
            require(self.changed.wait_for(lambda: self.pages, 15))

    # Events run on the reading thread, so they only post and never wait for an answer.
    def event(self, method, params, session):
        name = 'on_' + method.replace('.', '_')
        if hasattr(self, name):
            with self.changed:
                getattr(self, name)(params, session)
                self.changed.notify_all()

    def on_Target_attachedToTarget(self, params, _):
        target, session = params['targetInfo'], params['sessionId']
        if target['type'] != 'page':
            return
        self.pages[target['targetId']] = session
        self.address[target['targetId']] = target['url']
        self.pipe.post('Page.enable', session=session)
        self.pipe.post('Inspector.enable', session=session)
        self.sequence, self.picture, self.casting = self.sequence + 1, None, None

    def on_Target_targetInfoChanged(self, params, _):
        target = params['targetInfo']
        if target['targetId'] in self.pages:
            self.address[target['targetId']] = target['url']

    def on_Target_targetDestroyed(self, params, _):
        if self.pages.pop(params['targetId'], None):
            self.sequence, self.picture, self.casting = self.sequence + 1, None, None

    def on_Page_frameNavigated(self, params, session):
        if 'parentId' not in params['frame']:
            (self.failed.add if params['frame'].get('unreachableUrl') else self.failed.discard)(session)
            self.quality = 0

    def on_Inspector_targetCrashed(self, _, session):
        self.failed.add(session)

    def on_Page_javascriptDialogOpening(self, params, session):
        # Nobody can see a browser dialog here. Leaving a page is allowed, every question is answered no.
        self.pipe.post('Page.handleJavaScriptDialog', dict(accept=params['type'] in ('beforeunload', 'alert')), session)

    def on_Page_screencastFrame(self, params, session):
        ack = threading.Timer(0.08, self.acknowledge, (params['sessionId'], session))
        ack.daemon = True
        ack.start()
        if session != self.casting:
            return
        if len(params['data']) * 3 // 4 > PICTURE_LIMIT:
            self.quality = min(self.quality + 1, len(QUALITIES) - 1)
            self.casting = None
            return
        meta = params['metadata']
        # Replaced, never queued: a viewer that is slow or away misses pictures and gets the newest one.
        self.sequence += 1
        self.picture = dict(width=round(meta['deviceWidth']), height=round(meta['deviceHeight']), data=params['data'])

    def acknowledge(self, number, session):
        try:
            self.pipe.post('Page.screencastFrameAck', dict(sessionId=number), session)
        except OSError:
            pass  # The browser closed meanwhile.

    def current(self):
        """The newest page. A pop-up comes first until it closes."""
        require(self.pages)
        return list(self.pages.items())[-1]

    def cast(self):
        session = self.current()[1]
        if self.casting != session:
            self.casting = session
            self.pipe.post('Page.stopScreencast', session=session)
            self.pipe.post('Page.startScreencast', dict(format='jpeg', quality=QUALITIES[self.quality]), session)

    def tidy(self):
        """Nobody watches: stop making pictures and forget the last one."""
        with self.changed:
            if self.casting and time.monotonic() - self.watched > WATCH_SECONDS:
                self.pipe.post('Page.stopScreencast', session=self.casting)
                self.casting, self.picture = None, None

    # The whole list of what a caller can ask.
    def ask_frame(self, after):
        with self.changed:
            self.watched = time.monotonic()
            deadline = self.watched + 1
            while not (self.picture and self.sequence > after) and time.monotonic() < deadline:
                self.cast()
                self.changed.wait(0.2)
            fresh = self.picture and self.sequence > after
            return dict(sequence=self.sequence, **self.picture) if fresh else None

    def ask_status(self):
        with self.changed:
            target, session = self.current()
            url = urlsplit(self.address[target])
            failed = session in self.failed
        shown = url.hostname + (f':{url.port}' if url.port else '') + url.path if url.hostname else ''
        return dict(address=shown, failed=failed, field=None if failed else self.field(session))

    def field(self, session):
        """Where the cursor is and whether to hide what is typed. Never what the field holds."""
        try:
            value = self.pipe.call('Runtime.evaluate', dict(expression=FIELD, returnByValue=True), session, 2)
            return value['result'].get('value')
        except ValueError:
            return None

    def ask_open(self, url):
        require(urlsplit(url).scheme in ('https', 'http') and urlsplit(url).hostname)
        self.pipe.call('Page.navigate', dict(url=url), self.current()[1], 20)

    def ask_size(self, width, height):
        require(280 <= width <= 1600 and 200 <= height <= 1600)
        session = self.current()[1]
        if (width, height) == PAGE:
            self.pipe.call('Emulation.clearDeviceMetricsOverride', session=session)
        else:
            metrics = dict(width=width, height=height, deviceScaleFactor=0, mobile=False)
            self.pipe.call('Emulation.setDeviceMetricsOverride', metrics, session)
        self.size = width, height

    def ask_input(self, events):
        with self.typing:
            for event in events:
                getattr(self, 'do_' + event['type'])(self.current()[1], event)

    def do_tap(self, session, event):
        for params in tap_events(event['x'] * self.size[0], event['y'] * self.size[1]):
            self.pipe.call('Input.dispatchMouseEvent', params, session)

    def do_scroll(self, session, event):
        at = dict(x=event['x'] * self.size[0], y=event['y'] * self.size[1])
        self.pipe.call('Input.dispatchMouseEvent', dict(type='mouseWheel', deltaX=event['dx'], deltaY=event['dy'], **at), session)

    def do_text(self, session, event):
        for letter in event['text']:
            for params in (dict(type='keyDown', key=letter, text=letter), dict(type='keyUp', key=letter)):
                self.pipe.call('Input.dispatchKeyEvent', params, session)

    def do_key(self, session, event):
        require(event['key'] in KEYS)
        for params in key_events(event['key']):
            self.pipe.call('Input.dispatchKeyEvent', params, session)

    def do_page(self, session, event):
        if event['to'] == 'reload':
            return self.pipe.call('Page.reload', session=session)
        history = self.pipe.call('Page.getNavigationHistory', session=session)
        index = history['currentIndex'] + {'back': -1, 'forward': 1}[event['to']]
        if 0 <= index < len(history['entries']):
            self.pipe.call('Page.navigateToHistoryEntry', dict(entryId=history['entries'][index]['id']), session)

    def close(self):
        """Close as a person would, so cookies and storage are written before the profile is saved."""
        try:
            self.pipe.post('Browser.close')
            self.pipe.process.wait(15)
        except (OSError, subprocess.TimeoutExpired):
            self.pipe.process.terminate()


class Request(StreamRequestHandler):
    def handle(self):
        while line := self.rfile.readline(65536):
            try:
                request = json.loads(line)
                ask = getattr(self.server.browser, 'ask_' + request.pop('ask'))
                reply = dict(ok=ask(**request))
            except Exception:
                reply = dict(error='refused')
            self.wfile.write(json.dumps(reply).encode() + b'\n')


class Server(ThreadingMixIn, UnixStreamServer):
    daemon_threads = True


def main(address, *command):
    os.umask(0o077)
    signal.pthread_sigmask(signal.SIG_BLOCK, (signal.SIGTERM, signal.SIGINT))
    size = '--window-size=%d,%d' % PAGE
    browser = Browser([*command, '--remote-debugging-pipe', size, 'about:blank'])
    server = Server(address, Request)
    server.browser = browser
    threading.Thread(target=server.serve_forever, daemon=True).start()
    while browser.pipe.process.poll() is None:
        browser.tidy()
        if signal.sigtimedwait((signal.SIGTERM, signal.SIGINT), 1):
            browser.close()
    os.unlink(address)
    sys.exit(browser.pipe.process.wait())


if __name__ == '__main__':
    main(*sys.argv[1:])
