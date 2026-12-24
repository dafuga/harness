"""One browser session on the encrypted profile, isolated like the container: fresh /tmp, read-only root."""
import base64
import ctypes
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import select
import signal
import socket
import subprocess
import sys
import time

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils, x25519
from cryptography.hazmat.primitives.ciphers.aead import ChaCha20Poly1305
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

UID = 64321
NAME = 'harness-browser-switch'
ORIGIN = 'https://broker.test'
BASE = '/v1/private-browser/'


def encode(data):
    return base64.urlsafe_b64encode(data).decode().rstrip('=')


class Phone:
    """Test-only approver. It signs and seals exactly as the enrolled phone does."""

    def __init__(self):
        self.signer = ec.generate_private_key(ec.SECP256R1())
        self.key = encode(os.urandom(32))
        point = self.signer.public_key().public_bytes(
            serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
        self.pins = dict(PROFILE_DEVICE='synthetic-phone', PROFILE_BROKER=ORIGIN, PROFILE_APPROVER=encode(point))

    def post(self, address, path, data, nonce=None):
        payload, nonce = json.dumps(data).encode(), nonce or encode(os.urandom(32))
        fields = ['CB-DEVICE-V1', ORIGIN, path, 'synthetic-phone', nonce, sha256(payload).hexdigest()]
        r, s = utils.decode_dss_signature(self.signer.sign('\n'.join(fields).encode(), ec.ECDSA(hashes.SHA256())))
        body = json.dumps(dict(deviceId='synthetic-phone', nonce=nonce, payload=encode(payload),
                               signature=encode(r.to_bytes(32, 'big') + s.to_bytes(32, 'big')))).encode()
        with socket.socket(socket.AF_UNIX) as pipe:
            pipe.settimeout(20)
            pipe.connect(address)
            pipe.sendall(f'POST {path} HTTP/1.0\r\nContent-Length: {len(body)}\r\n\r\n'.encode() + body)
            reply = b''.join(iter(lambda: pipe.recv(65536), b''))
        head, _, content = reply.partition(b'\r\n\r\n')
        return json.loads(content) if b' 200 ' in head.splitlines()[0] else None

    def approve(self, address):
        def challenge(path):
            data = dict(path=BASE + path, expiresAt=int(time.time() * 1000) + 20000)
            return self.post(address, BASE + 'challenge', data)['nonce']
        offer = self.post(address, BASE + 'offer', {}, challenge('offer'))['offer']
        runner = x25519.X25519PublicKey.from_public_bytes(base64.urlsafe_b64decode(offer.pop('runnerPublicKey') + '='))
        sender, salt = x25519.X25519PrivateKey.generate(), os.urandom(32)
        derived = HKDF(hashes.SHA256(), 32, salt, b'credential-broker/seal/v1').derive(sender.exchange(runner))
        sealed = ChaCha20Poly1305(derived).encrypt(bytes(12), self.key.encode(), offer['requestId'].encode())
        public = sender.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        offer['sealed'] = dict(senderPublicKey=encode(public), salt=encode(salt), ciphertext=encode(sealed))
        return self.post(address, BASE + 'submit', offer, challenge('submit'))


class Box:
    """Start a session, approve it from the phone, then stop it cleanly or kill it."""
    displays = iter(range(700, 999))

    def __init__(self, keeper, store, browser, url, phone, stall=False, then=(None, None), reopen='1'):
        self.phone = phone
        version = subprocess.run([str(browser), '--version'], capture_output=True, text=True, check=True).stdout
        spec = dict(keeper=str(keeper), store=str(store), browser=str(browser), url=url,
                    version=re.search(r'[0-9.]{8,}', version)[0],
                    display=next(self.displays), stall=stall, pins=phone.pins,
                    other=str(then[0]), next=then[1], reopen=reopen)
        self.process = subprocess.Popen(
            ['unshare', '-m', '-u', '-p', '-f', '--propagation', 'private',
             sys.executable, '-I', __file__, json.dumps(spec)],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)

    def address(self):
        """Where the phone can approve, once the keeper asks for it. None when the session ended."""
        while self.process.poll() is None:
            children = Path(f'/proc/{self.process.pid}/task/{self.process.pid}/children').read_text().split()
            address = children and f'/proc/{children[0]}/root/tmp/protected/phone.sock'
            if address and os.path.exists(address):
                return address
            time.sleep(0.05)
        return None

    def waits_for_approval(self):
        """True when the session asked the phone and opened nothing by itself."""
        return bool(self.address()) and not select.select([self.process.stdout], [], [], 2)[0]

    def switch(self, command='switch'):
        """True once the other browser runs, without the phone. False when the keeper refused."""
        self.process.stdin.write(command + '\n')
        self.process.stdin.flush()
        return self.process.stdout.readline() == 'open\n'

    def open(self):
        """True once the browser runs. False when the keeper refused the profile."""
        address = self.address()
        if not address:
            return False
        self.phone.approve(address)
        return self.process.stdout.readline() == 'open\n'

    def stop(self):
        """True when the browser closed and the keeper saved."""
        self.process.stdin.write('stop\n')
        self.process.stdin.flush()
        return self.process.wait(60) == 0

    def stop_until_pending(self, store):
        self.process.stdin.write('stop\n')
        self.process.stdin.flush()
        deadline = time.monotonic() + 40
        while not (store / 'profile.pending').exists() and time.monotonic() < deadline:
            time.sleep(0.02)
        time.sleep(0.5)
        return (store / 'profile.pending').exists() and self.process.poll() is None

    def kill(self):
        """Kill the whole session at once, and return only when it is gone."""
        try:
            children = Path(f'/proc/{self.process.pid}/task/{self.process.pid}/children').read_text().split()
        except FileNotFoundError:
            children = []
        for child in children:
            # The first process of the namespace. The kernel kills everything else in it.
            os.kill(int(child), signal.SIGKILL)
        self.process.kill()
        self.process.wait()
        while any(os.path.exists(f'/proc/{child}') for child in children):
            time.sleep(0.05)


def isolate(spec, prepare=None):
    def mount(*args):
        subprocess.run(['mount', *args], check=True)
    base = Path('/mnt')
    mount('-t', 'tmpfs', 'tmpfs', str(base))
    for name in ('upper', 'work', 'root'):
        (base / name).mkdir()
    root = base / 'root'
    mount('-t', 'overlay', 'overlay', '-o', f'lowerdir=/,upperdir={base}/upper,workdir={base}/work', str(root))
    (root / 'profile').mkdir()
    mount('--bind', spec['store'], str(root / 'profile'))
    mount('--rbind', '/dev', str(root / 'dev'))
    mount('-t', 'proc', 'proc', str(root / 'proc'))
    mount('-t', 'tmpfs', '-o', 'nosuid,nodev,size=1g,mode=1777', 'tmpfs', str(root / 'tmp'))
    if prepare:
        prepare(root)
    mount('-o', 'remount,ro', str(root))
    socket.sethostname(NAME)
    os.chroot(root)
    os.chdir('/')
    os.setgroups([])
    os.setgid(UID)
    os.setuid(UID)
    os.umask(0o077)


class ClientMessage(ctypes.Structure):
    _fields_ = [('type', ctypes.c_int), ('serial', ctypes.c_ulong), ('send_event', ctypes.c_int),
                ('display', ctypes.c_void_p), ('window', ctypes.c_ulong), ('message_type', ctypes.c_ulong),
                ('format', ctypes.c_int), ('data', ctypes.c_long * 5), ('pad', ctypes.c_long * 24)]


def close(browser, display, light):
    """Close full Chrome's windows as the entrypoint does, so it saves its state. The light browser has none."""
    if light:
        return browser.send_signal(signal.SIGTERM)
    x = ctypes.CDLL('libX11.so.6')
    for name in ('XOpenDisplay', 'XDefaultRootWindow', 'XInternAtom'):
        getattr(x, name).restype = ctypes.c_void_p if name == 'XOpenDisplay' else ctypes.c_ulong
    connection = ctypes.c_void_p(x.XOpenDisplay(display.encode()))
    parent, root, count = ctypes.c_ulong(), ctypes.c_ulong(), ctypes.c_uint()
    windows = ctypes.POINTER(ctypes.c_ulong)()
    x.XQueryTree(connection, ctypes.c_ulong(x.XDefaultRootWindow(connection)), ctypes.byref(root),
                 ctypes.byref(parent), ctypes.byref(windows), ctypes.byref(count))
    protocols, delete = (x.XInternAtom(connection, name, 0) for name in (b'WM_PROTOCOLS', b'WM_DELETE_WINDOW'))
    for window in windows[:count.value]:
        found, size = ctypes.POINTER(ctypes.c_ulong)(), ctypes.c_int()
        if x.XGetWMProtocols(connection, ctypes.c_ulong(window), ctypes.byref(found), ctypes.byref(size)):
            event = ClientMessage(type=33, window=window, message_type=protocols, format=32)
            event.data[0] = delete
            x.XSendEvent(connection, ctypes.c_ulong(window), 0, ctypes.c_long(0), ctypes.byref(event))
    x.XSync(connection, 0)


def keeper_command(spec):
    if not spec['stall']:
        return [sys.executable, '-I', spec['keeper']]
    # Hold the save after the new archive is written and before it replaces the last good one.
    code = 'import os,runpy,sys,time; os.fsync=lambda _: time.sleep(600); runpy.run_path(sys.argv[1], run_name="__main__")'
    return [sys.executable, '-I', '-c', code, spec['keeper']]


def is_light(browser):
    return 'headless-shell' in browser


def launch(browser, url, home, quiet):
    profile = home + '/google-chrome'
    os.makedirs(profile, exist_ok=True)
    for name in ('Lock', 'Cookie', 'Socket'):
        Path(profile, 'Singleton' + name).unlink(missing_ok=True)
    light = ['--remote-debugging-port=0'] if is_light(browser) else []
    # The test host forbids the user namespaces Chrome's sandbox needs. The product keeps its sandbox.
    return subprocess.Popen([browser, '--user-data-dir=' + profile, '--no-sandbox', '--no-first-run',
                             '--no-default-browser-check', '--disable-gpu', '--disable-sync',
                             '--window-size=600,1100', *light, url], start_new_session=True, **quiet)


def shut(browser, display, light):
    """Close the browser and wait until its whole process group is gone."""
    for _ in range(20):
        close(browser, display, light)
        try:
            browser.wait(0.5)
            break
        except subprocess.TimeoutExpired:
            continue
    else:
        sys.exit(5)
    for _ in range(100):
        try:
            # This process is the first in its namespace, so it also reaps the browser's orphans.
            while os.waitpid(-browser.pid, os.WNOHANG)[0]:
                pass
        except ChildProcessError:
            pass
        try:
            os.killpg(browser.pid, 0)
        except ProcessLookupError:
            return
        time.sleep(0.1)
    sys.exit(4)


def session(spec):
    """The entrypoint's order: unlock, display, browser, close the browser, then save."""
    home, name = '/tmp/protected/home', spec['browser']
    env = dict(PATH='/usr/bin:/bin', HOME=home, XDG_CONFIG_HOME=home + '/.config', XDG_CACHE_HOME='/tmp/cache',
               DISPLAY=f':{spec["display"]}', PROFILE_BROWSER='light' if is_light(name) else 'full',
               PROFILE_VERSION=spec['version'], PROFILE_REOPEN=spec['reopen'], **spec['pins'])
    keeper = subprocess.Popen(keeper_command(spec), env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    if keeper.stdout.readline() != 'ready\n':
        sys.exit(3)
    quiet = dict(env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    display = subprocess.Popen(['Xvfb', env['DISPLAY'], '-screen', '0', '600x1100x24', '-nolisten', 'tcp'], **quiet)
    time.sleep(1)
    browser = launch(name, spec['url'], home, quiet)
    print('open', flush=True)
    for command in iter(sys.stdin.readline, ''):
        if command == 'stop\n':
            break
        if command == 'switch\n':
            shut(browser, env['DISPLAY'], is_light(name))
        keeper.stdin.write('switch\n')
        keeper.stdin.flush()
        if keeper.stdout.readline() != 'switched\n':
            sys.exit(3)
        name = spec['other']
        browser = launch(name, spec['next'], home, quiet)
        print('open', flush=True)
    shut(browser, env['DISPLAY'], is_light(name))
    display.terminate()
    keeper.stdin.write('save\n')
    keeper.stdin.flush()
    sys.exit(keeper.wait(60))


if __name__ == '__main__':
    options = json.loads(sys.argv[1])
    isolate(options)
    session(options)
