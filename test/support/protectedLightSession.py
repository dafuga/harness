"""A synthetic shop inside the network-disabled container. Run with `serve`, or with `seen` to ask what reached it."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import sys
from urllib.request import urlopen

PORT = 18766
FORM = '''<!doctype html><title>MOCK shop</title><body style="margin:0;background:#dfe9f2">
<form method=post action=/enter><input type=password name=p style="width:100vw;height:40vh;font-size:40px"></form>'''
HOME = '''<!doctype html><title>MOCK shop</title><body style="margin:0;background:#dff2e3"><h1>Signed in</h1><p id=n></p>
<form method=post action=/enter style="position:fixed;top:50vh;margin:0">
<input name=note style="width:100vw;height:40vh;font-size:40px"></form>
<script>let i = 0; setInterval(() => n.textContent = 'Update ' + i++, 50)</script>'''


class Shop(BaseHTTPRequestHandler):
    seen = []

    def log_message(self, *_args):
        pass

    def reply(self, status, body='', **headers):
        self.send_response(status)
        for name, value in headers.items():
            self.send_header(name.replace('_', '-'), value)
        self.end_headers()
        self.wfile.write(body.encode())

    def do_GET(self):
        if self.path == '/seen':
            return self.reply(200, json.dumps(self.seen))
        signed_in = 'shop=synthetic' in self.headers.get('Cookie', '')
        path = self.path.partition('?')[0]
        if path == '/home':
            self.seen.append('home signed in' if signed_in else 'home signed out')
        self.reply(200, HOME if path == '/home' and signed_in else FORM, Content_Type='text/html')

    def do_POST(self):
        typed = self.rfile.read(int(self.headers['Content-Length'])).decode()
        self.seen.append(typed)
        good = typed == 'p=synthetic-password'
        cookie = dict(Set_Cookie='shop=synthetic; Max-Age=86400; Path=/; HttpOnly') if good else {}
        self.reply(303, Location='/home', **cookie)


if sys.argv[1] == 'serve':
    ThreadingHTTPServer(('127.0.0.1', PORT), Shop).serve_forever()
else:
    print(urlopen(f'http://127.0.0.1:{PORT}/seen').read().decode())