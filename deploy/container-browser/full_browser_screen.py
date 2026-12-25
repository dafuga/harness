"""A small client for the virtual display inside this container: the newest picture, keys and the pointer."""
import ctypes
import socket
import struct
from subprocess import DEVNULL, run
import threading
import time

SHIFT, ALT = 0xffe1, 0xffe9
KEYSYMS = {
    'Backspace': 0xff08, 'Delete': 0xffff, 'Enter': 0xff0d, 'Tab': 0xff09, 'Escape': 0xff1b, 'ArrowUp': 0xff52,
    'ArrowDown': 0xff54, 'ArrowLeft': 0xff51, 'ArrowRight': 0xff53, 'Home': 0xff50, 'End': 0xff57, 'PageUp': 0xff55,
    'PageDown': 0xff56,
}
RAW, CURSOR, SCREENS = 0, -239, -308
PAUSE = 0.08


def keysym(letter):
    code = ord(letter)
    if letter == '\n':
        return KEYSYMS['Enter']
    if code < 32 or 127 <= code < 160:
        raise ValueError('Refused')
    return code if code < 256 else 0x1000000 | code


class Desk:
    """The display itself: which window gets the next key, how large it is, and which letters the keyboard has."""

    def __init__(self):
        self.kinds = {}
        self.x = ctypes.CDLL('libX11.so.6')
        self.x.XOpenDisplay.restype = ctypes.c_void_p
        self.display = ctypes.c_void_p(self.x.XOpenDisplay(None))
        if not self.display:
            raise OSError('No display')
        self.x.XGetKeyboardMapping.restype = ctypes.POINTER(ctypes.c_ulong)
        self.known, self.spare = self.keyboard()
        self.room = len(self.spare)
        # Taught letters and their keys, the ones not used for longest first.
        self.taught = {}
        # Capitals come with their small letters. This happens while Chrome starts, long before anyone types.
        self.teach(range(0xa1, 0x100))

    def window(self):
        """0 or 1 when no window has it."""
        window, revert = ctypes.c_ulong(), ctypes.c_int()
        self.x.XGetInputFocus(self.display, ctypes.byref(window), ctypes.byref(revert))
        return window.value

    def keyboard(self):
        first, last, width = ctypes.c_int(), ctypes.c_int(), ctypes.c_int()
        self.x.XDisplayKeycodes(self.display, ctypes.byref(first), ctypes.byref(last))
        count = last.value - first.value + 1
        table = self.x.XGetKeyboardMapping(self.display, ctypes.c_ubyte(first.value), count, ctypes.byref(width))
        rows = [table[n * width.value:(n + 1) * width.value] for n in range(count)]
        self.x.XFree(table)
        return {key for row in rows for key in row}, [first.value + n for n, row in enumerate(rows) if not any(row)]

    def parts(self, keys):
        """A long text in parts that each need no more new letters than there are spare keys."""
        part, new = [], set()
        for key in keys:
            if key not in self.known and key not in new:
                if len(new) == self.room:
                    yield part
                    part, new = [], set()
                new.add(key)
            part.append(key)
        yield part

    def teach(self, keys):
        """Give letters the keyboard lacks a key. True when it had to: Chrome then needs a moment to learn them."""
        wanted = dict.fromkeys(key + 32 if 0xc0 <= key < 0xdf and key != 0xd7 else key for key in keys)
        missing = [key for key in wanted if key not in self.known and key not in self.taught]
        for key in wanted:
            if key in self.taught:
                self.taught[key] = self.taught.pop(key)
        for key in missing:
            # When every spare key is used, the letter not used for longest gives up its key.
            code = self.spare.pop() if self.spare else self.taught.pop(next(iter(self.taught)))
            self.taught[key] = code
            self.x.XChangeKeyboardMapping(self.display, code, 1, ctypes.byref(ctypes.c_ulong(key)), 1)
        self.x.XSync(self.display, 0)
        return bool(missing)

    def is_pop_up(self, window):
        if window not in self.kinds:
            asked = run(['xprop', '-id', str(window), 'WM_WINDOW_ROLE'], capture_output=True, stdin=DEVNULL, timeout=2, check=True)
            self.kinds[window] = b'"browser"' not in asked.stdout
        return self.kinds[window]

    def resize(self, window, width, height):
        self.x.XMoveResizeWindow(self.display, ctypes.c_ulong(window), 0, 0, width, height)
        self.x.XFlush(self.display)


class Screen:
    """One connection. Closing it forgets the picture and lets go of every key."""

    def __init__(self, port):
        self.changed, self.sending = threading.Condition(), threading.Lock()
        self.pixels, self.width, self.height, self.version, self.layout = b'', 0, 0, 0, None
        self.closed = False
        self.socket = socket.create_connection(('127.0.0.1', port), 5)
        self.stream = self.socket.makefile('rb')
        self.greet()
        self.socket.settimeout(None)
        threading.Thread(target=self.listen, daemon=True).start()

    def read(self, form):
        return struct.unpack(form, self.take(struct.calcsize(form)))

    def take(self, size):
        data = self.stream.read(size)
        if len(data) != size:
            raise OSError('The display closed')
        return data

    def send(self, data):
        with self.sending:
            self.socket.sendall(data)

    def greet(self):
        self.take(12)
        self.send(b'RFB 003.008\n')
        if 1 not in self.take(self.read('>B')[0]):
            raise OSError('Unexpected display')
        self.send(b'\x01')
        if self.read('>I') != (0,):
            raise OSError('Unexpected display')
        self.send(b'\x01')
        self.resized(*self.read('>HH'))
        self.take(16)
        self.take(self.read('>I')[0])
        # 32 bits a pixel: blue, green, red and one unused byte.
        self.send(struct.pack('>B3x4B3H3B3x', 0, 32, 24, 0, 1, 255, 255, 255, 16, 8, 0))
        self.send(struct.pack('>BxH3i', 2, 3, RAW, CURSOR, SCREENS))
        self.request(False)

    def request(self, newer):
        self.send(struct.pack('>BBHHHH', 3, newer, 0, 0, self.width, self.height))

    def resized(self, width, height):
        self.width, self.height, self.pixels = width, height, bytearray(width * height * 4)

    def listen(self):
        try:
            while True:
                kind, = self.read('>B')
                if kind == 0:
                    self.update()
                elif kind == 1:
                    self.take(self.read('>xHH')[1] * 6)
                elif kind == 3:
                    self.take(self.read('>3xI')[0])
                elif kind != 2:
                    raise OSError('Unexpected message')
        except (OSError, ValueError, struct.error):
            self.close()

    def update(self):
        whole = True
        for _ in range(self.read('>xH')[0]):
            x, y, width, height, encoding = self.read('>4Hi')
            if encoding == RAW:
                self.draw(x, y, width, height, self.take(width * height * 4))
            elif encoding == CURSOR:
                self.take(width * height * 4 + (width + 7) // 8 * height)
            elif encoding == SCREENS:
                screens = [self.take(16) for _ in range(self.read('>B3x')[0])]
                with self.changed:
                    self.layout = screens[0]
                    if (width, height) != (self.width, self.height):
                        self.resized(width, height)
                        whole = False
            else:
                raise OSError('Unexpected picture')
        with self.changed:
            # After a new size the picture is empty until the next update.
            self.version += whole
            self.changed.notify_all()
        time.sleep(PAUSE if whole else 0)
        self.request(whole)

    def draw(self, x, y, width, height, data):
        with self.changed:
            for row in range(height):
                start = ((y + row) * self.width + x) * 4
                self.pixels[start:start + width * 4] = data[row * width * 4:(row + 1) * width * 4]

    def rows(self, top, bottom):
        with self.changed:
            return bytes(self.pixels[top * self.width * 4:bottom * self.width * 4])

    def resize(self, width, height):
        with self.changed:
            if not self.changed.wait_for(lambda: self.layout or self.closed, 3) or self.closed:
                raise OSError('The display has no size to change')
            one = struct.pack('>I4H', struct.unpack('>I', self.layout[:4])[0], 0, 0, width, height) + self.layout[12:]
        self.send(struct.pack('>BxHHBx', 251, width, height, 1) + one)

    def key(self, *keys):
        """Press and let go in one message, so no window that opens in between learns the key."""
        down = [struct.pack('>BB2xI', 4, 1, key) for key in keys]
        up = [struct.pack('>BB2xI', 4, 0, key) for key in reversed(keys)]
        self.send(b''.join(down + up))

    def pointer(self, x, y, *buttons):
        self.send(b''.join(struct.pack('>BBHH', 5, button, x, y) for button in (buttons or (0,))))

    def close(self):
        with self.changed:
            self.closed = True
            self.pixels = b''
            self.changed.notify_all()
        try:
            self.socket.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
