"""The private socket both browsers answer on: a fixed list of requests, one JSON line in, one out."""
import json
from socketserver import StreamRequestHandler, ThreadingMixIn, UnixStreamServer

# One picture must fit in one sealed packet of 256 KB, base64 included.
PICTURE_LIMIT = 170_000
QUALITIES = (70, 45, 25, 10)
WATCH_SECONDS = 5


def require(condition):
    if not condition:
        raise ValueError('Refused')


class PageChanged(Exception):
    """The person saw another page than the one that is open now."""


class Request(StreamRequestHandler):
    def handle(self):
        while line := self.rfile.readline(65536):
            try:
                request = json.loads(line)
                ask = getattr(self.server.browser, 'ask_' + request.pop('ask'))
                reply = dict(ok=ask(**request))
            except PageChanged:
                reply = dict(error='page-changed')
            except Exception:
                reply = dict(error='refused')
            self.wfile.write(json.dumps(reply).encode() + b'\n')


class Server(ThreadingMixIn, UnixStreamServer):
    daemon_threads = True
