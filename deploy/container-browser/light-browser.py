"""Runs the light browser over a private pipe and answers a fixed list of requests on a private socket.

There is no debugging port, and a caller can never send a browser command of its own. One JSON line in, one out.
"""
import json
import os
from pathlib import Path
import secrets
import signal
import subprocess
import sys
import threading
import time
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).parent))
sys.dont_write_bytecode = True
from browser_view_server import (  # noqa: E402
    PICTURE_LIMIT, QUALITIES, WATCH_SECONDS, PageChanged, Request, Server, leave_page, require)
from light_browser_input import (  # noqa: E402
    CARD_FORM, CLEAR_CARD_FIELDS, FIELD, KEYS, key_events, safe_card_fields, safe_field, tap_events)
from protected_sign_in import GOOGLE_ACCOUNT_PAGE, classify_google  # noqa: E402

PAGE = (1280, 800)
SIGN_IN_SECONDS = 12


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
        # The sign-in check's own page. It is never shown and takes no input. `unsorted` waits to learn which one it is.
        self.aside, self.unsorted = None, None
        # Numbers go on from the clock, so a viewer's last number stays valid when the browser is opened again.
        self.sequence, self.picture, self.quality = int(time.time() * 1000), None, 0
        self.size, self.watched, self.casting = PAGE, 0, None
        # The page and size of the last picture. Positions are fractions of it, and a pop-up has a size of its own.
        self.shown = ('', *PAGE)
        # `page` names what is open now. `leaving` pages take no input, `ready` is when a page's own pictures start.
        self.page, self.leaving, self.loader, self.ready = '', set(), {}, {}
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

    def turn(self):
        """Another page is open: pictures and input that belong to the one before are over."""
        self.page = secrets.token_hex(8)
        self.sequence, self.picture, self.casting = self.sequence + 1, None, None

    def on_Target_attachedToTarget(self, params, _):
        target, session = params['targetInfo'], params['sessionId']
        # A page made ready in advance has a subtype. Nobody has opened it yet.
        if target['type'] != 'page' or target.get('subtype'):
            return
        if self.unsorted is not None and not target.get('openerId'):
            self.unsorted.append(params)
            return
        if self.aside and target.get('openerId') == self.aside['target']:
            self.pipe.post('Target.closeTarget', dict(targetId=target['targetId']))
            return
        self.pages[target['targetId']] = session
        self.address[target['targetId']] = target['url']
        self.pipe.post('Page.enable', session=session)
        self.pipe.post('Page.setLifecycleEventsEnabled', dict(enabled=True), session)
        self.pipe.post('Inspector.enable', session=session)
        if self.size != PAGE:
            self.pipe.post('Emulation.setDeviceMetricsOverride', self.metrics(), session)
        # A pop-up its opener can still reach starts paused, whatever was asked above.
        self.pipe.post('Runtime.runIfWaitingForDebugger', session=session)
        self.turn()

    def on_Target_targetInfoChanged(self, params, _):
        target = params['targetInfo']
        if target['targetId'] in self.pages:
            self.address[target['targetId']] = target['url']

    def on_Target_targetDestroyed(self, params, _):
        if self.pages.pop(params['targetId'], None):
            self.turn()

    def on_Page_frameStartedNavigating(self, params, session):
        if self.pages.get(params['frameId']) == session and 'ameDocument' not in params['navigationType']:
            self.leaving.add(session)

    def on_Page_frameStoppedLoading(self, params, session):
        if self.pages.get(params['frameId']) == session:
            self.leaving.discard(session)

    def on_Page_lifecycleEvent(self, params, session):
        # The browser may show the old page a little longer. Those pictures must not pass for the new page.
        wait = dict(firstPaint=0.1, load=1).get(params['name'])
        if wait and params['loaderId'] == self.loader.get(session):
            self.ready[session] = min(self.ready[session], time.time() + wait)

    def on_Page_frameNavigated(self, params, session):
        if self.aside and session == self.aside['session']:
            # Only an address that really loaded. A failed page would still name the one it was asked for.
            if 'parentId' not in params['frame']:
                self.aside['url'] = '' if params['frame'].get('unreachableUrl') else params['frame']['url']
        elif 'parentId' not in params['frame']:
            (self.failed.add if params['frame'].get('unreachableUrl') else self.failed.discard)(session)
            self.quality = 0
            self.leaving.discard(session)
            self.loader[session] = params['frame']['loaderId']
            # Without a sign of its first paint, the browser gives up the old picture after 4 seconds.
            self.ready[session] = time.time() + (1 if params.get('type') == 'BackForwardCacheRestore' else 5)
            self.turn()

    def on_Inspector_targetCrashed(self, _, session):
        self.failed.add(session)

    def on_Page_javascriptDialogOpening(self, params, session):
        # Nobody can see a browser dialog here. Leaving a page is allowed, every question is answered no.
        self.pipe.post('Page.handleJavaScriptDialog', dict(accept=params['type'] in ('beforeunload', 'alert')), session)

    def on_Page_screencastFrame(self, params, session):
        ack = threading.Timer(0.08, self.acknowledge, (params['sessionId'], session))
        ack.daemon = True
        ack.start()
        meta = params['metadata']
        if session != self.casting or meta.get('timestamp', 0) < self.ready.get(session, 0):
            return
        if len(params['data']) * 3 // 4 > PICTURE_LIMIT:
            self.quality = min(self.quality + 1, len(QUALITIES) - 1)
            self.casting = None
            return
        # Replaced, never queued: a viewer that is slow or away misses pictures and gets the newest one.
        self.sequence += 1
        self.shown = self.page, round(meta['deviceWidth']), round(meta['deviceHeight'])
        self.picture = dict(zip(('page', 'width', 'height'), self.shown), data=params['data'])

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
        if self.casting != session and time.time() >= self.ready.get(session, 0):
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
        return dict(address=shown, failed=failed, field=None if failed else self.field(target, session))

    def field(self, target, session):
        """Where the cursor is and whether to hide what is typed. Never what the field holds."""
        try:
            # A world of its own: the page cannot change what this script sees or answers.
            world = self.pipe.call('Page.createIsolatedWorld', dict(frameId=target, worldName='harness'), session, 2)
            asked = dict(expression=FIELD, returnByValue=True, contextId=world['executionContextId'])
            return safe_field(self.pipe.call('Runtime.evaluate', asked, session, 2))
        except ValueError:
            return safe_field(None)

    def ask_card_form(self):
        """Reads top-frame card field descriptors and page identity. Never reads field values."""
        with self.changed:
            target, session = self.current()
            page_url, page_token, failed = self.address[target], self.page, session in self.failed
        require(not failed and page_url and page_token)
        world = self.pipe.call('Page.createIsolatedWorld', dict(frameId=target, worldName='harness'), session, 2)
        asked = dict(expression=CARD_FORM, returnByValue=True, contextId=world['executionContextId'])
        fields = safe_card_fields(self.pipe.call('Runtime.evaluate', asked, session, 2))
        return dict(pageUrl=page_url, pageToken=page_token, fields=fields)

    def ask_clear_card_fields(self):
        """Clears top-frame card inputs after a fill failure or post-fill page change."""
        with self.changed:
            target, session = self.current()
            failed = session in self.failed
        if failed:
            return None
        world = self.pipe.call('Page.createIsolatedWorld', dict(frameId=target, worldName='harness'), session, 2)
        asked = dict(expression=CLEAR_CARD_FIELDS, returnByValue=True, contextId=world['executionContextId'])
        self.pipe.call('Runtime.evaluate', asked, session, 2)
        return None

    def ask_sign_in(self):
        """Whether the saved sign-in still works, seen in a page of its own. The caller cannot choose the page."""
        with self.typing:
            target = self.open_aside()
            try:
                session, deadline = self.aside['session'], time.monotonic() + SIGN_IN_SECONDS
                self.pipe.call('Page.enable', session=session)
                self.pipe.post('Page.navigate', dict(url=GOOGLE_ACCOUNT_PAGE), session)
                with self.changed:
                    self.changed.wait_for(lambda: classify_google(self.aside['url']) != 'unknown', deadline - time.monotonic())
                    return classify_google(self.aside['url'])
            finally:
                self.aside = None
                self.pipe.call('Target.closeTarget', dict(targetId=target))

    def open_aside(self):
        with self.changed:
            self.unsorted = []
        target = None
        try:
            target = self.pipe.call('Target.createTarget', dict(url='about:blank', background=True))['targetId']
            with self.changed:
                mine = lambda: [p for p in self.unsorted if p['targetInfo']['targetId'] == target]  # noqa: E731
                require(self.changed.wait_for(mine, 5))
                self.aside = dict(target=target, session=mine()[0]['sessionId'], url='')
            return target
        finally:
            with self.changed:
                others, self.unsorted = [p for p in self.unsorted if p['targetInfo']['targetId'] != target], None
                # A page the site itself opened in that moment is an ordinary one.
                for params in others:
                    self.on_Target_attachedToTarget(params, None)

    def ask_open(self, url):
        require(urlsplit(url).scheme in ('https', 'http') and urlsplit(url).hostname)
        self.pipe.call('Page.navigate', dict(url=url), self.current()[1], 20)

    def ask_size(self, width, height):
        require(280 <= width <= 1600 and 200 <= height <= 1600)
        with self.changed:
            # A page that opens from here on gets this size too.
            self.size = width, height
            sessions = list(self.pages.values())
        for session in sessions:
            if self.size == PAGE:
                self.pipe.call('Emulation.clearDeviceMetricsOverride', session=session)
            else:
                self.pipe.call('Emulation.setDeviceMetricsOverride', self.metrics(), session)

    def metrics(self):
        return dict(width=self.size[0], height=self.size[1], deviceScaleFactor=0, mobile=False)

    def point(self, page, event):
        """Where the person pointed, in the picture they saw."""
        shown, width, height = self.shown
        width, height = (width, height) if shown == page else self.size
        return dict(x=event['x'] * width, y=event['y'] * height)

    def ask_input(self, page, events):
        with self.typing:
            for event in events:
                getattr(self, 'do_' + event['type'])(page, event)

    def on(self, page, leaving=False):
        """The page the person saw, or a refusal. Asked again before every step, so between letters too."""
        with self.changed:
            session = self.current()[1]
            if page != self.page or (session in self.leaving and not leaving):
                raise PageChanged
            return session

    def step(self, page, session, kind, params):
        """One input event. When it opens or closes a page, the browser may never answer it."""
        waiter, started = dict(done=threading.Event()), time.monotonic()
        self.pipe.post(f'Input.dispatch{kind}Event', params, session, waiter)
        while not waiter['done'].wait(0.05):
            waited = time.monotonic() - started
            if waited > 0.3 and page != self.page:
                return
            require(waited < 8)
        require('result' in waiter or page != self.page)

    def press(self, page, down, up):
        self.step(page, self.on(page), 'Key', down)
        try:
            self.step(page, self.on(page), 'Key', up)
        except PageChanged:
            pass  # This key itself opened another page, which must not learn which key it was.

    def do_tap(self, page, event):
        move, down, up = tap_events(**self.point(page, event))
        self.step(page, self.on(page), 'Mouse', move)
        session = self.on(page)
        for params in (down, up):
            self.step(page, session, 'Mouse', params)

    def do_scroll(self, page, event):
        at = self.point(page, event)
        self.step(page, self.on(page), 'Mouse', dict(type='mouseWheel', deltaX=event['dx'], deltaY=event['dy'], **at))

    def do_text(self, page, event):
        for letter in event['text']:
            self.press(page, dict(type='keyDown', key=letter, text=letter), dict(type='keyUp', key=letter))

    def do_key(self, page, event):
        require(event['key'] in KEYS)
        self.press(page, *key_events(event['key']))

    def do_page(self, page, event):
        # Also while a page is still loading: this is how a person leaves one that hangs.
        session = self.on(page, leaving=True)
        if event['to'] == 'reload':
            return self.pipe.call('Page.reload', session=session)
        history = self.pipe.call('Page.getNavigationHistory', session=session)
        index = history['currentIndex'] + {'back': -1, 'forward': 1}[event['to']]
        if 0 <= index < len(history['entries']):
            self.pipe.call('Page.navigateToHistoryEntry', dict(entryId=history['entries'][index]['id']), session)

    def close(self, last):
        """Close as a person would, so cookies and storage are written before the profile is saved."""
        with self.changed:
            url = self.address[self.current()[0]] if self.pages else ''
        leave_page(last, url)
        try:
            self.pipe.post('Browser.close')
            self.pipe.process.wait(15)
        except (OSError, subprocess.TimeoutExpired):
            self.pipe.process.terminate()


def main(address, start, *command):
    os.umask(0o077)
    stopping = threading.Event()
    if hasattr(signal, 'sigtimedwait'):
        signal.pthread_sigmask(signal.SIG_BLOCK, (signal.SIGTERM, signal.SIGINT))
    else:
        signal.signal(signal.SIGTERM, lambda *_: stopping.set())
        signal.signal(signal.SIGINT, lambda *_: stopping.set())
    size = '--window-size=%d,%d' % PAGE
    browser = Browser([*command, '--remote-debugging-pipe', size, start])
    server = Server(address, Request)
    server.browser = browser
    threading.Thread(target=server.serve_forever, daemon=True).start()
    while browser.pipe.process.poll() is None:
        browser.tidy()
        stopped = signal.sigtimedwait((signal.SIGTERM, signal.SIGINT), 1) if hasattr(signal, 'sigtimedwait') else stopping.wait(1)
        if stopped:
            browser.close(Path(address).with_name('last-page'))
    os.unlink(address)
    sys.exit(browser.pipe.process.wait())


if __name__ == '__main__':
    main(*sys.argv[1:])
