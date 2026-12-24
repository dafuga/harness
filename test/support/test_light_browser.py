"""The light browser's driver against a synthetic site on this computer. Set LIGHT_BROWSER to the real browser."""
from base64 import b64decode
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
import threading
import time
import unittest

DRIVER = Path(__file__).resolve().parents[2] / 'deploy/container-browser/light-browser.py'
BROWSER = os.environ.get('LIGHT_BROWSER')
FORM = '''<title>x</title><body style="margin:0;height:3000px"><input id=a style="position:absolute;left:0;top:0;width:50%;height:100px">
<input id=b type=password style="position:absolute;left:0;top:200px;width:50%;height:100px">
<a href="/next" style="position:absolute;left:0;top:400px;width:50%;height:100px">next</a>
<a href="/popup" target=_blank style="position:absolute;left:0;top:600px;width:50%;height:100px">popup</a>
<script>const s=()=>fetch('/state',{method:'POST',body:JSON.stringify({a:a.value,b:b.value,y:scrollY,w:innerWidth,h:innerHeight})});
addEventListener('input',s);addEventListener('scroll',s);addEventListener('resize',s);s();
addEventListener('keydown',e=>e.key==='Enter'&&fetch('/enter',{method:'POST',body:'{}'}))</script>'''
NOISE = '''<canvas id=c width=1280 height=800></canvas><script>const x=c.getContext('2d'),d=x.createImageData(1280,800);
const go=()=>{for(let i=0;i<d.data.length;i+=4){d.data[i]=Math.random()*255;d.data[i+1]=Math.random()*255;d.data[i+2]=Math.random()*255;d.data[i+3]=255}
x.putImageData(d,0,0)};go();setInterval(go,300)</script>'''


class Site(ThreadingHTTPServer):
    def __init__(self):
        self.state, self.seen = {}, []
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
        if self.path == '/file':
            self.send_response(200)
            self.send_header('Content-Disposition', 'attachment; filename=x.bin')
            self.end_headers()
            return self.wfile.write(b'synthetic')
        self.reply({'/noise': NOISE, '/next': 'second', '/popup': 'small', '/ask': '<script>document.title=confirm("sure?");fetch("/said-"+document.title)</script>'}.get(self.path.split('?')[0], FORM))

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if self.path == '/state':
            self.server.state = body
        self.reply('')


@unittest.skipUnless(BROWSER, 'LIGHT_BROWSER is not set')
class Driver(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home, self.address, self.site = Path(temp.name), temp.name + '/view.sock', Site()
        self.addCleanup(self.site.server_close)
        self.start()

    def start(self):
        flags = os.environ.get('LIGHT_BROWSER_FLAGS', '').split()
        self.driver = subprocess.Popen([sys.executable, '-I', str(DRIVER), self.address, BROWSER, f'--user-data-dir={self.home}/profile', *flags],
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

    def send(self, *events):
        self.ask('input', events=list(events))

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
        self.until(lambda: self.site.state.get('y') == 300)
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
                     b'{"ask":"input","events":[{"type":"key","key":"F12"}]}', b'{"ask":"input","events":[{"type":"evaluate"}]}'):
            self.assertEqual(self.raw(line), dict(error='refused'), line)
        self.assertEqual(os.stat(self.address).st_mode & 0o077, 0)
        self.assertFalse((self.home / 'profile/DevToolsActivePort').exists(), 'no debugging port')

    def test_closing_keeps_what_the_site_stored(self):
        self.open('/form')
        self.assertEqual(self.stop(), 0)
        self.assertFalse(os.path.exists(self.address))
        self.assertTrue((self.home / 'profile/Default').is_dir())


if __name__ == '__main__':
    unittest.main()
