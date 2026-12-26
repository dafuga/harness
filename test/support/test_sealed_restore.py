"""Test the destination against the actual keeper format with disposable data."""
import fcntl
from hashlib import sha256
from io import BytesIO
import os
from pathlib import Path
from runpy import run_path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from cryptography.exceptions import InvalidTag

ROOT = Path(__file__).resolve().parents[2] / 'deploy/container-browser'
restore = run_path(str(ROOT / 'sealed-restore.py'))['restore']
keeper = run_path(str(ROOT / 'protected-profile.py'))


class Recovery(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.store = self.base / 'empty'
        self.store.mkdir()
        home = self.base / 'home'
        home.mkdir()
        (home / 'fixture').write_text('MOCK browser state')
        self.key = os.urandom(32)
        self.aad = b'protected-profile/v1/harness-browser-test'
        archive = self.base / 'profile.enc'
        with patch.dict(os.environ, PROFILE_BROWSER='full', PROFILE_VERSION='158.0.8127.88'):
            keeper['save'](archive, home, self.key, self.aad)
        self.data = archive.read_bytes()
        self.digest = sha256(self.data).hexdigest()

    def test_keeper_round_trip(self):
        restore(self.store, BytesIO(self.data), self.digest)
        archive = self.store / 'profile.enc'
        self.assertEqual(archive.stat().st_mode & 0o777, 0o600)
        self.assertNotIn(b'MOCK browser state', archive.read_bytes())
        with self.assertRaises(InvalidTag):
            keeper['restore'](archive, self.base / 'denied', os.urandom(32), self.aad)
        target = self.base / 'opened'
        keeper['restore'](archive, target, self.key, self.aad)
        self.assertEqual((target / 'fixture').read_text(), 'MOCK browser state')

    def test_wrong_digest_truncated_and_over_limit(self):
        truncated = self.data[:-1]
        cases = [
            ('wrong digest', self.data, '0' * 64),
            ('truncated archive', truncated, sha256(truncated).hexdigest()),
            ('malformed digest', self.data, 'bad'),
        ]
        for reason, data, digest in cases:
            with self.subTest(reason=reason), self.assertRaises(ValueError):
                restore(self.store, BytesIO(data), digest)
            self.assertEqual(list(self.store.iterdir()), [])
        with patch.dict(restore.__globals__, LIMIT=1), self.assertRaises(ValueError):
            restore(self.store, BytesIO(self.data), self.digest)
        self.assertEqual(list(self.store.iterdir()), [])

    def test_existing_file_link_and_sibling_survive(self):
        sibling = self.base / 'sibling'
        sibling.write_text('unchanged')
        link = self.store / 'profile.enc'
        link.symlink_to(sibling)
        with self.assertRaises(ValueError):
            restore(self.store, BytesIO(self.data), self.digest)
        self.assertTrue(link.is_symlink())
        self.assertEqual(sibling.read_text(), 'unchanged')
        link.unlink()
        link.write_text('original')
        with self.assertRaises(ValueError):
            restore(self.store, BytesIO(self.data), self.digest)
        self.assertEqual(link.read_text(), 'original')

    def test_active_writer_and_directory_link(self):
        handle = os.open(self.store, os.O_RDONLY)
        self.addCleanup(os.close, handle)
        fcntl.flock(handle, fcntl.LOCK_EX)
        with self.assertRaises(BlockingIOError):
            restore(self.store, BytesIO(self.data), self.digest)
        link = self.base / 'alias'
        link.symlink_to(self.store)
        with self.assertRaises(OSError):
            restore(link, BytesIO(self.data), self.digest)
        self.assertEqual(list(self.store.iterdir()), [])


if __name__ == '__main__':
    unittest.main()
