"""What the encrypted profile keeps, clears and refuses. Disposable files only, no browser."""
import json
import os
from pathlib import Path
from runpy import run_path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2] / 'deploy/container-browser'
keeper = run_path(str(ROOT / 'protected-profile.py'))
AAD = b'protected-profile/v1/harness-browser-test'
SITE = ['Default/Network/Cookies', 'Default/Local Storage/leveldb/1.log', 'Default/IndexedDB/site/1.log',
        'Default/Service Worker/CacheStorage/a/index', 'Default/Extensions/x/Cache/kept', 'component_crx_cache/x']
WORKERS = ['Default/Service Worker/Database/1.log', 'Default/Service Worker/ScriptCache/index']
CACHES = ['Default/Cache/Cache_Data/1', 'Default/Code Cache/js/1', 'Default/GPUCache/1', 'Default/DawnGraphiteCache/1',
          'Default/DawnWebGPUCache/1', 'GPUPersistentCache/GPUCache/1', 'ShaderCache/1', 'GrShaderCache/1']


class Archive(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base, self.key = Path(temp.name), os.urandom(32)
        self.archive, self.opened = self.base / 'profile.enc', 0

    def run_as(self, browser, version='158.0.8127.88'):
        return patch.dict(os.environ, PROFILE_BROWSER=browser, PROFILE_VERSION=version)

    def save(self, browser='full', version='158.0.8127.88'):
        home = self.base / 'source'
        for name in [*SITE, *WORKERS, *CACHES]:
            (home / 'google-chrome' / name).parent.mkdir(parents=True, exist_ok=True)
            (home / 'google-chrome' / name).write_text('MOCK ' + name)
        with self.run_as(browser, version):
            keeper['save'](self.archive, home, self.key, AAD)
        return self.archive.read_bytes()

    def open(self, browser, version='158.0.8127.88'):
        self.opened += 1
        home = self.base / str(self.opened)
        with self.run_as(browser, version):
            keeper['restore'](self.archive, home, self.key, AAD)
            keeper['admit'](home)
        chrome = home / 'google-chrome'
        return {str(p.relative_to(chrome)): p.read_text() for p in chrome.rglob('*') if p.is_file()}

    def next_record(self):
        """Opens the saved copy as a new session does and returns its record."""
        self.opened += 1
        home = self.base / str(self.opened)
        keeper['restore'](self.archive, home, self.key, AAD)
        record = json.loads((home / 'last-browser.json').read_text())
        keeper['session'].__globals__['hand_over_page'](home)
        return record

    def content(self, *names):
        return {name: 'MOCK ' + name for name in names}

    def test_leaves_out_only_rebuildable_caches(self):
        self.save()
        self.assertEqual(self.open('full'), self.content(*SITE, *WORKERS))

    def test_clears_registrations_only_from_full_to_light(self):
        self.save('full')
        self.assertEqual(self.open('light'), self.content(*SITE))
        self.save('light')
        self.assertEqual(self.open('light'), self.content(*SITE, *WORKERS))
        self.assertEqual(self.open('full'), self.content(*SITE, *WORKERS))

    def test_a_failed_clear_does_not_open(self):
        saved = self.save('full')
        with patch.object(keeper['admit'].__globals__['shutil'], 'rmtree', side_effect=OSError), \
                self.assertRaises(OSError):
            self.open('light')
        self.assertEqual(self.archive.read_bytes(), saved)

    def test_refuses_a_newer_profile_and_keeps_it(self):
        saved = self.save('full', '159.0.1.1')
        for browser in ('full', 'light'):
            with self.assertRaisesRegex(keeper['Refused'], 'newer browser'):
                self.open(browser)
        self.assertEqual(self.archive.read_bytes(), saved)
        self.assertTrue(self.open('full', '159.0.1.1'))
        self.assertTrue(self.open('full', '160.0.1.1'))

    def test_a_profile_from_before_the_record_counts_as_full_chrome(self):
        home = self.base / 'old'
        chrome = home / 'google-chrome'
        (chrome / 'Default/Service Worker/Database').mkdir(parents=True)
        (chrome / 'Last Version').write_text('158.0.8127.88')
        with self.run_as('light'):
            keeper['admit'](home)
        self.assertFalse((chrome / 'Default/Service Worker/Database').exists())
        for text in ('159.0.1.1', '', 'unknown'):
            (chrome / 'Last Version').write_text(text)
            with self.run_as('full'), self.assertRaises((ValueError, keeper['Refused'])):
                keeper['admit'](home)

    def test_the_record_is_inside_the_encrypted_part(self):
        saved = self.save()
        self.assertNotIn(b'last-browser', saved)
        self.assertNotIn(b'158.0.8127.88', saved)
        home = self.base / 'record'
        keeper['restore'](self.archive, home, self.key, AAD)
        record = json.loads((home / 'last-browser.json').read_text())
        self.assertEqual(record, dict(browser='full', version='158.0.8127.88'))

    def test_the_last_page_is_saved_encrypted_and_replaced_every_time(self):
        left = self.base / 'last-page'
        left.write_text('https://shop.example/orders/7?card=synthetic#part')
        saved = self.save('light')
        self.assertNotIn(b'shop.example', saved)
        left.unlink()
        self.assertEqual(self.next_record()['page'], 'https://shop.example/orders/7')
        self.assertEqual(left.read_text(), 'https://shop.example/orders/7')
        left.write_text('https://other.example/')
        self.save('full')
        self.assertEqual(self.next_record()['page'], 'https://other.example/')
        # A page that may not be saved removes the one from before.
        for url in ('http://shop.example/orders', None):
            left.unlink(missing_ok=True)
            if url:
                left.write_text(url)
            self.save('light')
            left.unlink(missing_ok=True)
            self.assertNotIn('page', self.next_record())
            self.assertFalse(left.exists())

    def test_what_may_be_saved_of_an_address(self):
        kept = keeper['save'].__globals__['kept_page']
        site = 'https://shop.example'
        same = ('/', '/orders/7', '/authors/ann', '/client/T01/C02', '/blog/design', '/u/0/', '/sessions-of-music')
        for path in same:
            for end in ('', '?a=synthetic', '#synthetic', '?a=1#b?c', ';jsessionid=synthetic', ';jsessionid=x?a=1'):
                self.assertEqual(kept(site + path + end), site + path, path + end)
        for path in ('/login', '/users/sign_in', '/Sign-In/x', '/%6Cogin', '/oauth2/authorize', '/auth/callback',
                     '/reset-password/synthetic', '/verify/synthetic', '/invite/synthetic', '/magic/synthetic', '/sso/x',
                     '/session/new', '/saml2', '/confirm-email/x', '/logout'):
            self.assertEqual(kept(f'{site}{path}?code=synthetic#token=synthetic'), site + '/', path)
        for host in ('accounts.google.com', 'login.shop.example', 'auth.shop.example', 'shop.example:8443'):
            self.assertEqual(kept(f'https://{host}/v3/x?continue=synthetic'),
                             f'https://{host}/' + ('v3/x' if '8443' in host else ''))
        self.assertEqual(kept('https://name:synthetic@shop.example/a'), site + '/a')
        self.assertEqual(kept('https://shop.example'), site + '/')
        for url in ('http://shop.example/', 'about:blank', 'file:///etc/passwd', 'chrome-error://chromewebdata/', 'https://',
                    'https:///x', 'https://a b/', 'https://shop.example/\n--flag', 'https://shop.example:x/', '', None, 7,
                    'https://shop.example/' + 'a' * 9000):
            self.assertIsNone(kept(url), url)


if __name__ == '__main__':
    unittest.main()
