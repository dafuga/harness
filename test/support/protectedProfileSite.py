"""Synthetic website for the profile switch test. It reports which kinds of saved state survived."""
import json
import secrets
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

KINDS = ('cookie', 'session cookie', 'local storage', 'IndexedDB', 'service worker', 'cache storage')

PAGE = """<!doctype html><title>Synthetic site</title><script>
const act = new URL(location).searchParams.get('do'), box = new URL(location).searchParams.get('box');
const db = () => new Promise((ok, no) => { const r = indexedDB.open('site', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('marks'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const store = async (mode, work) => { const d = await db(), t = d.transaction('marks', mode, {durability: 'strict'});
  const r = work(t.objectStore('marks')); await new Promise((ok, no) => { t.oncomplete = ok; t.onabort = no; }); d.close(); return r.result; };
const has = async (mark) => ({ 'local storage': localStorage.getItem(mark) === 'kept',
  'IndexedDB': await store('readonly', (s) => s.get(mark)) === 'kept',
  'cache storage': !!(await caches.match('/mark/' + mark)) });
const state = async () => { const worker = await fetch('/worker').then((r) => r.text()), marks = {};
  for (const mark of ['login', 'change']) marks[mark] = { ...await has(mark), 'service worker': worker === 'worker ' + mark || worker === 'worker change' };
  return marks; };
const report = async (when) => fetch('/report?' + new URLSearchParams({ box, when }), { method: 'POST', body: JSON.stringify(await state()) });
const install = async (mark) => { await navigator.serviceWorker.register('/worker.js?mark=' + mark);
  for (let i = 0; i < 100 && await fetch('/worker').then((r) => r.text()) !== 'worker ' + mark; i++) await new Promise((r) => setTimeout(r, 50)); };
const add = async (mark) => { await fetch('/set?mark=' + mark, { method: 'POST' }); localStorage.setItem(mark, 'kept');
  await store('readwrite', (s) => s.put('kept', mark)); await (await caches.open('site')).put('/mark/' + mark, new Response('kept')); await install(mark).catch(() => {}); };
const clear = async () => { await fetch('/clear', { method: 'POST' }); localStorage.clear(); await store('readwrite', (s) => s.clear());
  await caches.delete('site'); for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); };
(async () => { try { await report('before'); if (act === 'logout') await clear(); else if (act !== 'read') await add(act);
  if (act !== 'logout') await report('after'); await fetch('/report?' + new URLSearchParams({ box, when: 'done' }), { method: 'POST', body: '{}' });
} catch (e) { await fetch('/report?' + new URLSearchParams({ box, when: 'failed' }), { method: 'POST', body: JSON.stringify({ error: String(e) }) }); } })();
</script>"""

WORKER = """const mark = new URL(location).searchParams.get('mark');
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => { if (new URL(e.request.url).pathname === '/worker') e.respondWith(new Response('worker ' + mark)); });"""


class Site:
    """Loopback only. Cookie values are random, checked here and never printed."""

    def __init__(self):
        self.values = {(mark, kind): secrets.token_hex(16) for mark in ('login', 'change') for kind in KINDS[:2]}
        self.reports = {}
        self.arrived = threading.Condition()
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), self.handler())
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def url(self, box, act):
        return f'http://127.0.0.1:{self.server.server_port}/?box={box}&do={act}'

    def wait(self, box, seconds=30):
        """The state the page saw before and after its action."""
        with self.arrived:
            self.arrived.wait_for(lambda: {'done', 'failed'} & set(self.reports.get(box, {})), seconds)
            return self.reports.get(box, {})

    def record(self, box, when, marks, cookies):
        for mark in ('login', 'change'):
            for kind in KINDS[:2]:
                if mark in marks:
                    marks[mark][kind] = self.values[mark, kind] in cookies
        with self.arrived:
            self.reports.setdefault(box, {})[when] = marks
            self.arrived.notify_all()

    def handler(site):
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_):
                pass

            def reply(self, body='', kind='text/html', cookies=()):
                self.send_response(200)
                self.send_header('Content-Type', kind)
                self.send_header('Cache-Control', 'no-store')
                for cookie in cookies:
                    self.send_header('Set-Cookie', cookie + '; Path=/; HttpOnly; SameSite=Lax')
                self.end_headers()
                self.wfile.write(body.encode())

            def do_GET(self):
                path = urlsplit(self.path).path
                if path == '/worker.js':
                    return self.reply(WORKER, 'text/javascript')
                return self.reply('no worker' if path == '/worker' else PAGE if path == '/' else '')

            def do_POST(self):
                parts = urlsplit(self.path)
                query = {name: value[0] for name, value in parse_qs(parts.query).items()}
                body = self.rfile.read(int(self.headers.get('Content-Length') or 0))
                if parts.path == '/report':
                    site.record(query['box'], query['when'], json.loads(body), self.headers.get('Cookie', ''))
                    return self.reply()
                names = [f'{mark}{kind[:3]}' for mark in ('login', 'change') for kind in KINDS[:2]]
                if parts.path == '/clear':
                    return self.reply(cookies=[f'{name}=; Max-Age=0' for name in names])
                mark = query['mark']
                return self.reply(cookies=[
                    f'{mark}coo={site.values[mark, "cookie"]}; Max-Age=86400',
                    f'{mark}ses={site.values[mark, "session cookie"]}'])
        return Handler
