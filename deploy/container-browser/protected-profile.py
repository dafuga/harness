"""One-shot iPhone unlock for the protected Chrome image. No plaintext on the volume."""
import base64
import fcntl
from hashlib import sha256
from http.server import BaseHTTPRequestHandler
import io
import json
import os
from pathlib import Path
import shutil
import signal
from socketserver import UnixStreamServer
import sys
import tarfile
import time
import uuid

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils, x25519
from cryptography.hazmat.primitives.ciphers.aead import AESGCM, ChaCha20Poly1305
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

BASE = '/v1/private-browser/'
LIMIT = 256 * 1024 * 1024


def now():
    return int(time.time() * 1000)


def require(condition):
    if not condition:
        raise ValueError('Locked')


def encode(data):
    return base64.urlsafe_b64encode(data).decode().rstrip('=')


def decode(value, size=None):
    data = base64.urlsafe_b64decode(value + '===')
    require(encode(data) == value and (size is None or len(data) == size))
    return data


def verify(path, proof):
    device = os.environ['PROFILE_DEVICE']
    require(device and proof['deviceId'] == device)
    payload = decode(proof['payload'])
    decode(proof['nonce'], 32)
    fields = ['CB-DEVICE-V1', os.environ['PROFILE_BROKER'], path, device,
              proof['nonce'], sha256(payload).hexdigest()]
    verifier = os.environ['PROFILE_APPROVER']
    if path == BASE + 'submit':
        verifier = os.environ.get('PROFILE_DECISION_KEY', verifier)
    pin = decode(verifier, 65)
    key = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), pin)
    raw = decode(proof['signature'], 64)
    signature = utils.encode_dss_signature(int.from_bytes(raw[:32], 'big'), int.from_bytes(raw[32:], 'big'))
    key.verify(signature, '\n'.join(fields).encode('ascii'), ec.ECDSA(hashes.SHA256()))
    return json.loads(payload)


def unseal(private, request, sealed):
    peer = x25519.X25519PublicKey.from_public_bytes(decode(sealed['senderPublicKey'], 32))
    derive = HKDF(hashes.SHA256(), 32, decode(sealed['salt'], 32), b'credential-broker/seal/v1')
    cipher = ChaCha20Poly1305(derive.derive(private.exchange(peer)))
    return decode(cipher.decrypt(bytes(12), decode(sealed['ciphertext'], 59), request.encode()).decode(), 32)


class Unlock:
    def __init__(self, name):
        self.private = x25519.X25519PrivateKey.generate()
        public = self.private.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        self.public = encode(public)
        self.scope = dict(executor=name, tabId=name, origin='https://profile.harness.invalid',
                          field='profile-key', action='unlock-profile', requestId=str(uuid.uuid4()),
                          runnerFingerprint=sha256(public).hexdigest(), expiresAt=now() + 60000,
                          recipeDigest=sha256(('unlock-profile/v1/' + name).encode()).hexdigest())
        self.starts = set()
        self.pending = {}

    def accept(self, path, proof):
        payload = verify(path, proof)
        nonce = proof['nonce']
        current = now()
        require(current < self.scope['expiresAt'])
        if path == BASE + 'challenge':
            require(nonce not in self.starts and len(self.starts) < 128)
            require(payload['path'] in (BASE + 'offer', BASE + 'submit'))
            require(current < payload['expiresAt'] <= current + 30000)
            self.starts.add(nonce)
            token = encode(os.urandom(32))
            expiry = min(current + 30000, self.scope['expiresAt'])
            self.pending[token] = (payload['path'], expiry)
            return dict(nonce=token, expiresAt=expiry)
        target, expiry = self.pending.pop(nonce)
        require(target == path and current < expiry)
        if path == BASE + 'offer':
            require(payload == {})
            return dict(offer=dict(self.scope, runnerPublicKey=self.public))
        sealed = payload.pop('sealed')
        require(payload == self.scope)
        return unseal(self.private, self.scope['requestId'], sealed)


class Request(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_POST(self):
        server = self.server
        try:
            size = int(self.headers['Content-Length'])
            require(0 < size <= 16384)
            reply = server.unlock.accept(self.path, json.loads(self.rfile.read(size)))
            if isinstance(reply, bytes):
                server.restore(reply)
                server.finished = True
                reply = dict(status='completed')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(reply).encode())
        except Exception:
            server.finished = True
            server.failed = True
            self.send_response(403)
            self.end_headers()


def restore(archive, home, key, aad):
    home.mkdir(mode=0o700)
    if not archive.exists():
        return
    require(archive.stat().st_size <= LIMIT + 28)
    data = archive.read_bytes()
    plain = AESGCM(key).decrypt(data[:12], data[12:], aad)
    with tarfile.open(fileobj=io.BytesIO(plain), mode='r:') as tar:
        remaining = LIMIT
        for member in tar:
            # Fresh private tmpfs. Never create links, devices or archive-supplied permissions.
            relative = Path(member.name)
            require(relative.parts and not relative.is_absolute() and '..' not in relative.parts)
            target = home / relative
            if member.isdir():
                target.mkdir(mode=0o700, parents=True, exist_ok=True)
                continue
            require(member.type in (tarfile.REGTYPE, tarfile.AREGTYPE) and not member.sparse)
            require(0 <= member.size <= remaining)
            remaining -= member.size
            target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            with tar.extractfile(member) as source, target.open('xb') as output:
                shutil.copyfileobj(source, output)
                require(output.tell() == member.size)


def save(archive, home, key, aad):
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode='w', dereference=False) as tar:
        for path in home.rglob('*'):
            if not path.is_symlink() and (path.is_dir() or path.is_file()):
                require(buffer.tell() + path.stat().st_size <= LIMIT)
                tar.add(path, arcname=str(path.relative_to(home)), recursive=False,
                        filter=lambda item: item if item.isfile() or item.isdir() else None)
    require(buffer.tell() <= LIMIT)
    nonce = os.urandom(12)
    pending = archive.with_suffix('.pending')
    with pending.open('wb') as out:
        out.write(nonce + AESGCM(key).encrypt(nonce, buffer.getvalue(), aad))
        out.flush()
        os.fsync(out.fileno())
    pending.replace(archive)
    directory = os.open(archive.parent, os.O_RDONLY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)


def session(store, work, name):
    archive = store / 'profile.enc'
    home = work / 'home'
    aad = ('protected-profile/v1/' + name).encode()
    require(all(p.name in ('profile.enc', 'profile.pending') and p.is_file() and not p.is_symlink()
                for p in store.iterdir()))
    address = work / 'phone.sock'
    pending = work / 'bind.sock'
    signal.alarm(60)
    with UnixStreamServer(str(pending), Request) as server:
        server.unlock = Unlock(name)
        server.failed = server.finished = False
        def load(key):
            restore(archive, home, key, aad)
            server.key = key
        server.restore = load
        # The executor treats phone.sock as readiness. Publish only after listen, without replacing a peer.
        os.link(pending, address)
        pending.unlink()
        while not server.finished:
            server.handle_request()
        require(not server.failed)
        del server.unlock
    signal.alarm(0)
    address.unlink()
    print('ready', flush=True)
    if sys.stdin.readline() == 'save\n':
        save(archive, home, server.key, aad)


if __name__ == '__main__':
    try:
        os.umask(0o077)
        require(any(line.split()[1:3] == ['/tmp', 'tmpfs'] for line in Path('/proc/mounts').read_text().splitlines()))
        require(os.statvfs('/').f_flag & os.ST_RDONLY)
        store = Path('/profile')
        lock = os.open(store, os.O_RDONLY | os.O_DIRECTORY)
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        work = Path('/tmp/protected')
        work.mkdir(mode=0o700)
        session(store, work, os.uname().nodename)
    except Exception:
        sys.exit('Protected profile locked or save failed.')
