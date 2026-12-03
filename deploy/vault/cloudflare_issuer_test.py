import os
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from cloudflare_api import ACCOUNT
from cloudflare_runner import BUCKET, R2_POLICY
from provider_runner_io import open_store


NOW = datetime(2026, 12, 2, tzinfo=timezone.utc)
EXPIRES = '2026-12-02T00:10:00Z'
TOKEN_ID = 'b' * 32
BOOTSTRAP_ID = 'a' * 32
VALUE = 'synthetic-issuer-' + 'b' * 25
ACCOUNT_RESOURCE = f'com.cloudflare.api.account.{ACCOUNT}'
BUCKET_RESOURCE = f'com.cloudflare.edge.r2.bucket.{ACCOUNT}_default_{BUCKET}'
PERMISSIONS = {
    'Account API Tokens Write': ('1' * 32, 'com.cloudflare.api.account'),
    'Workers R2 Storage Read': ('2' * 32, 'com.cloudflare.api.account'),
    R2_POLICY: ('3' * 32, 'com.cloudflare.edge.r2.bucket'),
    'Access: Service Tokens Write': ('4' * 32, 'com.cloudflare.api.account'),
    'Access: Apps and Policies Write': ('5' * 32, 'com.cloudflare.api.account'),
}


class CloudflareIssuerTest(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.store = Path(work.name).resolve()
        self.directory = open_store(str(self.store))
        self.addCleanup(os.close, self.directory)
        self.events = []
        self.reply_id = TOKEN_ID
        self.verify_id = BOOTSTRAP_ID
        self.revoke_id = TOKEN_ID
        self.unknown_create = False
        self.payload = None

    def call(self, method, path, payload=None):
        self.events.append((method, path))
        if path == '/tokens/verify':
            return {'id': self.verify_id, 'status': 'active'}
        if path == '/tokens/permission_groups':
            return [
                {'name': name, 'id': identifier, 'scopes': [scope], 'is_selectable': True}
                for name, (identifier, scope) in PERMISSIONS.items()
            ]
        if method == 'POST' and path == '/tokens':
            if self.unknown_create:
                raise TimeoutError()
            self.payload = payload
            return {**payload, 'id': self.reply_id, 'value': VALUE, 'status': 'active'}
        if method == 'DELETE' and path == f'/tokens/{TOKEN_ID}':
            return {'id': self.revoke_id}
        self.fail(f'Unexpected mock operation {method} {path}')

    def listed(self, path):
        self.events.append(('GET', path))
        return []

    def issue_with(self, lane, use):
        from cloudflare_issuer import issue_with_issuer

        return issue_with_issuer((lane, NOW), (self.call, self.listed), (self.directory, BOOTSTRAP_ID), use)

    def stored_in_vault(self, value):
        self.events.append(('VAULT', 'stored'))
        self.assertTrue(value == VALUE)
        return 17

    def assert_issued_and_revoked(self, lane, policy):
        self.assertEqual(self.issue_with(lane, self.stored_in_vault), 17)
        self.assertEqual(self.payload['name'], f'cloudflare-personal-{lane}-issuer')
        self.assertEqual(self.payload['expires_on'], EXPIRES)
        observed = {
            resource: [group['id'] for group in rule['permission_groups']]
            for rule in self.payload['policies'] for resource in rule['resources']
        }
        self.assertEqual(observed, policy)
        expected = [('POST', '/tokens'), ('VAULT', 'stored'), ('DELETE', f'/tokens/{TOKEN_ID}')]
        self.assertEqual(self.events[-3:], expected)
        self.assertFalse(any(self.store.iterdir()))

    def test_scoped_issuer_is_used_and_revoked(self):
        cases = (
            ('r2', {ACCOUNT_RESOURCE: ['1' * 32, '2' * 32], BUCKET_RESOURCE: ['3' * 32]}),
            ('access', {ACCOUNT_RESOURCE: ['4' * 32, '5' * 32]}),
        )
        for lane, policy in cases:
            with self.subTest(lane=lane):
                self.assert_issued_and_revoked(lane, policy)

    def test_failed_vault_store_revokes_and_unknown_revocation_blocks_retry(self):
        def vault_denied(_value):
            raise OSError()

        with self.assertRaises(OSError):
            self.issue_with('r2', vault_denied)
        self.assertEqual(self.events[-1], ('DELETE', f'/tokens/{TOKEN_ID}'))
        self.assertFalse(any(self.store.iterdir()))

        self.revoke_id = 'e' * 32
        with self.assertRaises(ValueError):
            self.issue_with('r2', vault_denied)
        marker, = self.store.iterdir()
        self.assertNotIn(VALUE, marker.read_text())
        self.events.clear()
        with self.assertRaises(ValueError):
            self.issue_with('r2', self.fail)
        self.assertFalse(any(method == 'POST' for method, *_ in self.events))

    def test_wrong_bootstrap_or_unknown_provider_result_fails_closed(self):
        self.verify_id = 'e' * 32
        with self.assertRaises(ValueError):
            self.issue_with('access', self.fail)
        self.assertEqual(self.events, [('GET', '/tokens/verify')])
        self.verify_id = BOOTSTRAP_ID
        self.unknown_create = True
        with self.assertRaises(TimeoutError):
            self.issue_with('access', self.fail)
        self.assertEqual(self.events[-1], ('POST', '/tokens'))
        self.assertTrue((self.store / 'cloudflare-personal-access-issuer.pending').is_file())


if __name__ == '__main__':
    unittest.main()
