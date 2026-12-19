"""Runs only inside the per-run, network-disabled TEST Chrome container."""
import base64, ctypes as c, os, struct, subprocess, sys, time, zlib
from http.server import BaseHTTPRequestHandler, HTTPServer


class Page(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.end_headers()
        self.wfile.write(b"""<title>Harness ready</title>
        <body style="background:#235ad1;color:white;font:48px sans-serif"
        onclick="document.title='Harness controlled';this.style.background='#178855';this.innerText='Controlled'">
        Harness TEST</body>""")


action = sys.argv[1]
if action == 'serve':
    HTTPServer(('127.0.0.1', 8137), Page).serve_forever()
os.environ['DISPLAY'] = ':99'
x = c.CDLL('libX11.so.6')
xt = c.CDLL('libXtst.so.6')
x.XOpenDisplay.restype = c.c_void_p
d = c.c_void_p(x.XOpenDisplay(None))
assert d.value
root = x.XDefaultRootWindow(d)
w = x.XDisplayWidth(d, 0)
h = x.XDisplayHeight(d, 0)


def press(symbol, down=True):
    code = x.XKeysymToKeycode(d, symbol)
    assert code and xt.XTestFakeKeyEvent(d, code, int(down), 0)


def tap(symbol):
    press(symbol)
    press(symbol, False)


def check(title):
    x.XSync(d, 0)
    for _ in range(40):
        if title in subprocess.check_output(['wmctrl', '-l']):
            time.sleep(.3)
            return
        time.sleep(.1)
    raise RuntimeError('Chrome title did not change')


if action == 'navigate':
    press(0xffe3)
    tap(ord('l'))
    press(0xffe3, False)
    for char in 'http://127.0.0.1:8137/':
        if char == ':':
            press(0xffe1)
            tap(ord(';'))
            press(0xffe1, False)
        else:
            tap(ord(char))
    tap(0xff0d)
    check(b'Harness ready')
elif action == 'input':
    xt.XTestFakeMotionEvent(d, 0, w//2, h//2, 0)
    for state in (1, 0):
        xt.XTestFakeButtonEvent(d, 1, state, 0)
    check(b'Harness controlled')


class Image(c.Structure):
    _fields_ = [('meta', c.c_int * 4), ('data', c.c_void_p)]


def chunk(tag, body):
    return struct.pack('>I', len(body)) + tag + body + struct.pack('>I', zlib.crc32(tag + body))


x.XGetImage.restype = c.POINTER(Image)
frame = x.XGetImage(d, root, 0, 0, w, h, c.c_ulong(-1), 2)
pixels = c.string_at(frame.contents.data, w*h*4)
lines = bytearray()
for y in range(0, h, 2):
    row = pixels[y*w*4:(y+1)*w*4]
    rgb = bytearray(3*((w+1)//2))
    for i in range(3):
        rgb[i::3] = row[2-i::8]
    lines.extend(b'\0' + rgb)
header = struct.pack('>IIBBBBB', (w+1)//2, (h+1)//2, 8, 2, 0, 0, 0)
png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + chunk(b'IDAT', zlib.compress(lines)) + chunk(b'IEND', b'')
print(base64.b64encode(png).decode())
