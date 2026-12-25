"""Shows full Chrome's page on the private socket and passes a person's input on, like the light browser's driver.

Chrome itself is not touched. The picture and the input go through the virtual display, as they would for a person
at a screen. Which page is open, where it is on the screen and which field has the cursor come from accessibility.
"""
from collections import namedtuple
from io import BytesIO
import base64
import os
from pathlib import Path
import re
import secrets
import signal
from subprocess import SubprocessError
import sys
import threading
import time
from urllib.parse import urldefrag, urlsplit

import gi

gi.require_version('Atspi', '2.0')
from gi.repository import Atspi, GLib  # noqa: E402
from PIL import Image  # noqa: E402

sys.path.insert(0, str(Path(__file__).parent))
sys.dont_write_bytecode = True
from browser_view_server import (  # noqa: E402
    PICTURE_LIMIT, QUALITIES, WATCH_SECONDS, PageChanged, Request, Server, leave_page, require)
from full_browser_screen import ALT, KEYSYMS, SHIFT, Desk, Screen, keysym  # noqa: E402

PROBE_LOCK = Path('/tmp/harness-chrome-session/probe.lock')
# Chrome's window is never narrower than this. A narrower page is asked for in the same shape, but larger.
NARROWEST = 500
TALLEST = 2000
# A new page is shown once it has loaded and had time to paint, or after this long when it keeps loading.
SETTLE, LOADING = 0.3, 5
LANDED = 0.4
# Chrome learns a letter that is new on the keyboard a little later than the display.
LEARN = 0.7
# How far Chrome moves for one click of the wheel. The display knows whole clicks only.
WHEEL = 120
PLAIN = {'text', 'email', 'search', 'url', 'tel', 'number', 'date', 'time', 'month', 'week', 'datetime-local'}
HINT = re.compile(r'pass|pwd|secret|token|otp|code|pin|cvc|cvv|csc|card|security', re.I)

Box = namedtuple('Box', 'x y width height')
Look = namedtuple('Look', 'window frame document url')


def children(node):
    return [child for child in map(node.get_child_at_index, range(node.get_child_count())) if child]


def has(node, state):
    return node.get_state_set().contains(state)


def box_of(node):
    at = node.get_component_iface().get_extents(Atspi.CoordType.SCREEN)
    return Box(at.x, at.y, at.width, at.height)


def pane_of(document):
    """Where the page is on the screen. An empty page has no size of its own, but the pane around it has."""
    node = document
    while node and not all(box_of(node)[2:]):
        node = node.get_parent()
    return box_of(node)


def document_of(frame):
    for relation in frame.get_relation_set():
        if relation.get_relation_type() == Atspi.RelationType.EMBEDS:
            node = relation.get_target(0)
            if node and node.get_document_iface():
                return node
    return None


def is_secret(node):
    """What accessibility cannot name as an ordinary field counts as secret."""
    about = node.get_attributes()
    if node.get_role() == Atspi.Role.PASSWORD_TEXT:
        return True
    if about.get('tag') == 'input' and about.get('text-input-type') not in PLAIN:
        return True
    named = (about.get('id'), about.get('class'), about.get('placeholder-text'), node.get_name(), node.get_description())
    return 'tag' not in about or any(HINT.search(name) for name in named if name)


class Page:
    """What a person at the screen could see of Chrome's active window. One question at a time."""

    def __init__(self, profile, desk):
        self.profile, self.lock, self.desk = Path(profile), threading.RLock(), desk
        self.app, self.last, self.token, self.since = None, None, '', 0
        focused = Atspi.StateSet.new([Atspi.StateType.FOCUSED])
        every, none = Atspi.CollectionMatchType.ALL, Atspi.CollectionMatchType.NONE
        self.focused = Atspi.MatchRule.new(focused, every, {}, none, [], none, [], none, False)
        Atspi.set_timeout(1000, 1000)

    def look(self):
        """The active window and its page, or nothing while neither is certain. A change gives a new token."""
        with self.lock:
            try:
                now = self.find()
            except (AttributeError, GLib.Error, OSError, ValueError):
                self.app = now = None
            if now is None or self.last is None or now != self.last:
                self.token, self.since = secrets.token_hex(8), time.monotonic()
            self.last = now or self.last
            return now

    def find(self):
        context = GLib.MainContext.default()
        while context.pending():
            context.iteration(False)
        if self.app is None:
            pid = int(os.readlink(self.profile / 'SingletonLock').rsplit('-', 1)[-1])
            self.app = next(app for app in children(Atspi.get_desktop(0)) if app.get_process_id() == pid)
        window = self.desk.window()
        active = [frame for frame in children(self.app) if has(frame, Atspi.StateType.ACTIVE)]
        require(window > 1 and len(active) == 1)
        frame, document = active[0], document_of(active[0])
        if document is None:
            # Chrome's own question, such as a sign-in box, is shown over the page it belongs to.
            require(self.last)
            document = document_of(self.last.frame)
        url = document.get_document_iface().get_document_attribute_value('URI') or ''
        return Look(window, frame if document_of(frame) else self.last.frame, document, urldefrag(url)[0])

    def settled(self, look):
        waited = time.monotonic() - self.since
        with self.lock:
            return waited > LOADING or (waited > SETTLE and not has(look.document, Atspi.StateType.BUSY))

    def field(self, look):
        """The node with the cursor when it takes text, or nothing."""
        with self.lock:
            nodes = look.document.get_collection_iface().get_matches(
                self.focused, Atspi.CollectionSortOrder.CANONICAL, 0, True)
            return nodes[-1] if nodes and has(nodes[-1], Atspi.StateType.EDITABLE) else None

    def written(self, look):
        """Changes when a letter arrived in the field. It holds no text."""
        try:
            with self.lock:
                text = self.field(look).get_text_iface()
                return text.get_character_count(), text.get_caret_offset()
        except (AttributeError, GLib.Error):
            return None


def being_checked():
    """The reviewed sign-in check has a window of its own open. Nobody is shown that one or types into it."""
    try:
        inode = str(PROBE_LOCK.stat().st_ino)
    except FileNotFoundError:
        return False
    return any(line.split()[-3].endswith(':' + inode) for line in Path('/proc/locks').read_text().splitlines())


class View:
    def __init__(self, profile, port, desk):
        self.page, self.port, self.screen, self.used = Page(profile, desk), port, None, 0
        self.opening, self.typing, self.drawing, self.fitting = (threading.Lock() for _ in range(4))
        self.wanted, self.rest = None, dict(page='')
        # Numbers go on from the clock, so a viewer's last number stays valid when the browser is opened again.
        self.sequence, self.picture, self.drawn = int(time.time() * 1000), None, None
        # The token and place of the last picture. Positions are fractions of it.
        self.shown = '', None

    def display(self, used=True):
        with self.opening:
            self.used = time.monotonic() if used else self.used
            if self.screen is None or self.screen.closed:
                self.screen = Screen(self.port)
            return self.screen

    def tidy(self):
        """Nobody watches: stop reading the screen and forget the last picture."""
        if self.wanted and self.screen:
            try:
                self.fit(used=False)
            except (AttributeError, GLib.Error, OSError, SubprocessError):
                pass  # Asked again in a second.
        with self.opening, self.drawing:
            if self.screen and time.monotonic() - self.used > WATCH_SECONDS:
                self.screen.close()
                self.screen, self.picture, self.drawn = None, None, None

    def area(self, screen, look):
        """The page itself, without Chrome's own bars."""
        with self.page.lock:
            at = pane_of(look.document)
        left, top = max(at.x, 0), max(at.y, 0)
        right, bottom = min(at.x + at.width, screen.width), min(at.y + at.height, screen.height)
        require(right - left > 20 and bottom - top > 20)
        return Box(left, top, right - left, bottom - top)

    def draw(self):
        """Replaced, never queued: a viewer that is slow or away misses pictures and gets the newest one."""
        screen, look = self.display(), self.page.look()
        token = self.page.token
        if look is None or being_checked() or not self.page.settled(look):
            self.picture = None
            return
        box, version = self.area(screen, look), screen.version
        if not version or (self.picture and self.drawn == (token, box, version)):
            return
        rows, width = screen.rows(box.y, box.y + box.height), screen.width
        require(len(rows) == width * box.height * 4)
        image = Image.frombytes('RGB', (width, box.height), rows, 'raw', 'BGRX').crop((box.x, 0, box.x + box.width, box.height))
        for quality in QUALITIES:
            jpeg = BytesIO()
            image.save(jpeg, 'JPEG', quality=quality)
            if jpeg.tell() <= PICTURE_LIMIT:
                break
        # The page may have changed meanwhile. Then nobody can say which one this picture shows.
        self.page.look()
        if token != self.page.token or being_checked():
            return
        self.sequence = max(self.sequence + 1, int(time.time() * 1000))
        self.drawn, self.shown = (token, box, version), (token, box)
        data = base64.b64encode(jpeg.getvalue()).decode()
        self.picture = dict(page=token, width=box.width, height=box.height, data=data)

    # The whole list of what a caller can ask.
    def ask_frame(self, after):
        deadline = time.monotonic() + 1
        while True:
            with self.drawing:
                try:
                    self.draw()
                except (AttributeError, GLib.Error, ValueError):
                    self.picture = None
                if self.picture and self.sequence > after:
                    return dict(sequence=self.sequence, **self.picture)
            if time.monotonic() > deadline:
                return None
            time.sleep(0.05)

    def ask_status(self):
        look = self.page.look()
        require(look and not being_checked())
        url = urlsplit(look.url)
        web = url.scheme in ('http', 'https') and url.hostname
        failed = url.scheme == 'chrome-error'
        address = url.hostname + (f':{url.port}' if url.port else '') + url.path if web else ''
        return dict(address=address, failed=failed, field=None if failed else self.field(look))

    def field(self, look):
        """Where the cursor is and whether to hide what is typed. Never what the field holds."""
        try:
            with self.page.lock:
                node = self.page.field(look)
                if node is None:
                    return None
                page, at = pane_of(look.document), box_of(node)
                part = lambda y: min(1, max(0, (y - page.y) / page.height))  # noqa: E731
                return dict(secret=is_secret(node), top=part(at.y), bottom=part(at.y + at.height))
        except (AttributeError, GLib.Error, ZeroDivisionError):
            return dict(secret=True, top=0, bottom=1)

    def ask_size(self, width, height):
        require(280 <= width <= 1600 and 200 <= height <= 1600)
        larger = max(1, NARROWEST / width)
        self.wanted = round(width * larger), min(TALLEST, round(height * larger))
        deadline = time.monotonic() + 4
        while not self.fit() and time.monotonic() < deadline:
            time.sleep(0.2)

    def fit(self, used=True):
        """One step towards the wanted size. True when there is nothing left to do now."""
        with self.fitting:
            screen, look = self.display(used), self.page.look()
            if look is None or not screen.version:
                return False
            with self.page.lock:
                # A pop-up keeps the size its site gave it. The main window gets its turn when that closed.
                if self.page.desk.is_pop_up(look.window):
                    return True
                before, _ = pane_of(look.document), time.sleep(0.15)
                page, frame = pane_of(look.document), box_of(look.frame)
            bars = frame.width - page.width, frame.height - page.height
            # While the window is changing, its parts do not fit together. Measure again later.
            if page != before or not (0 <= bars[0] <= 40 and 0 <= bars[1] <= 300):
                return False
            if (page.width, page.height) == self.wanted:
                return True
            size = self.wanted[0] + bars[0], self.wanted[1] + bars[1]
            if size != (screen.width, screen.height):
                screen.resize(*size)
                time.sleep(0.1)
            with self.page.lock:
                self.page.desk.resize(look.window, *size)
            return False

    def ask_input(self, page, events):
        with self.typing:
            for event in events:
                getattr(self, 'do_' + event['type'])(page, event)

    def on(self, page):
        """The page the person saw, or a refusal. Asked again before every step, so between letters too."""
        look = self.page.look()
        if look is None or page != self.page.token or being_checked():
            raise PageChanged
        # A long text is use too, also when nobody asks for a picture meanwhile.
        self.used = time.monotonic()
        return look

    def point(self, page, event):
        """Where the person pointed, in the picture they saw."""
        token, box = self.shown
        box = box if token == page else self.area(self.display(), self.on(page))
        return box.x + min(int(event['x'] * box.width), box.width - 1), box.y + min(int(event['y'] * box.height), box.height - 1)

    def do_tap(self, page, event):
        screen, at = self.display(), self.point(page, event)
        self.on(page)
        screen.pointer(*at)
        time.sleep(0.03)
        self.on(page)
        screen.pointer(*at, 1, 0)
        time.sleep(0.05)

    def do_scroll(self, page, event):
        screen, at = self.display(), self.point(page, event)
        # What is less than a click is kept for the next one, so small movements of a finger add up.
        rest = self.rest if self.rest['page'] == page else dict(page=page, dx=0, dy=0)
        for way, back, on in (('dy', 8, 16), ('dx', 32, 64)):
            amount = event[way] + rest[way]
            clicks = max(-40, min(40, round(amount / WHEEL)))
            rest[way] = amount - clicks * WHEEL if abs(clicks) < 40 else 0
            self.on(page)
            screen.pointer(*at, *(0, *((on if clicks > 0 else back), 0) * abs(clicks)))
        self.rest = rest

    def do_text(self, page, event):
        screen, keys = self.display(), [keysym(letter) for letter in event['text']]
        for part in self.page.desk.parts(keys):
            self.type(page, screen, part)

    def type(self, page, screen, keys):
        self.on(page)
        with self.page.lock:
            new = self.page.desk.teach(keys)
        time.sleep(LEARN if new else 0)
        for key in keys:
            look = self.on(page)
            before, deadline = self.page.written(look), time.monotonic() + LANDED
            self.on(page)
            screen.key(key)
            # The next letter waits until this one arrived, so what it sets off is seen first.
            time.sleep(0.01)
            while before and self.page.written(look) == before and time.monotonic() < deadline:
                time.sleep(0.005)

    def do_key(self, page, event):
        keys = (SHIFT, KEYSYMS['Tab']) if event['key'] == 'BackTab' else (KEYSYMS[event['key']],)
        self.press(page, *keys)

    def do_page(self, page, event):
        keys = dict(back=(ALT, KEYSYMS['ArrowLeft']), forward=(ALT, KEYSYMS['ArrowRight']), reload=(0xffc2,))
        self.press(page, *keys[event['to']])

    def press(self, page, *keys):
        screen = self.display()
        self.on(page)
        screen.key(*keys)
        time.sleep(0.1)


def open_desk():
    """Before anything else: accessibility that starts without a display never works again."""
    for _ in range(100):
        try:
            return Desk()
        except OSError:
            time.sleep(0.1)
    sys.exit('No display')


def main(address, profile, port='5900'):
    os.umask(0o077)
    signal.pthread_sigmask(signal.SIG_BLOCK, (signal.SIGTERM, signal.SIGINT))
    Path(address).unlink(missing_ok=True)
    view = View(profile, int(port), open_desk())
    server = Server(address, Request)
    server.browser = view
    threading.Thread(target=server.serve_forever, daemon=True).start()
    while not signal.sigtimedwait((signal.SIGTERM, signal.SIGINT), 1):
        server.browser.tidy()
    os.unlink(address)
    look = view.page.look()
    if look and not being_checked():
        leave_page(Path(address).with_name('last-page'), look.url)


if __name__ == '__main__':
    main(*sys.argv[1:])
