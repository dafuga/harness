"""Synthetic, offline lifecycle fixture. Expose the real phone socket with a disposable store."""
from pathlib import Path
from runpy import run_path
import io
import os
import sys
import tarfile
import time
from tempfile import TemporaryDirectory


def check_archive_boundary(profile):
    with TemporaryDirectory() as folder:
        root = Path(folder)
        archive = root / 'fixture.enc'
        sibling = root / 'sibling'
        sibling.write_bytes(b'unchanged')
        for index, (name, kind) in enumerate([
            ('../sibling', tarfile.REGTYPE), (str(sibling), tarfile.REGTYPE),
            ('link', tarfile.SYMTYPE), ('alias', tarfile.LNKTYPE), ('pipe', tarfile.FIFOTYPE)
        ]):
            payload = io.BytesIO()
            with tarfile.open(fileobj=payload, mode='w') as tar:
                member = tarfile.TarInfo(name)
                member.type = kind
                member.linkname = '../sibling'
                tar.addfile(member)
            nonce, key = os.urandom(12), os.urandom(32)
            archive.write_bytes(nonce + profile['AESGCM'](key).encrypt(nonce, payload.getvalue(), b'fixture'))
            home = root / str(index)
            try:
                profile['restore'](archive, home, key, b'fixture')
            except ValueError:
                assert not list(home.iterdir()) and sibling.read_bytes() == b'unchanged'
            else:
                raise AssertionError('Accepted an unsafe archive member')



profile = run_path(sys.argv[1])
store = Path(sys.argv[2])
work = Path(sys.argv[3])
if work.name == '0':
    check_archive_boundary(profile)


class FixtureServer(profile['UnixStreamServer']):
    def server_activate(self):
        # Reproduce a descheduled keeper between bind and listen on the second unlock.
        if (work.parent / 'slow-listen').exists():
            (work.parent / 'slow-listen').unlink()
            time.sleep(0.3)
        super().server_activate()


profile['session'].__globals__['UnixStreamServer'] = FixtureServer
clock = profile["now"]
profile["session"].__globals__["now"] = lambda: clock() + (90000 if (work / "expire").exists() else 0)
profile['session'](store, work, sys.argv[4] if len(sys.argv) > 4 else 'harness-browser-fixture')
