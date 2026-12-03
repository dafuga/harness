import hashlib
import json
import os
import socket
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

import cloudflare_runner as runner
from cloudflare_runner_fixture import (
    ACCESS_APP_ID, ACCESS_TOKEN_ID, ACCESS_VALUE, PERMISSION, R2_VALUE, TOKEN_ID, Fixture,
)
from provider_runner_io import open_store, write_record


NOW = datetime(2026, 12, 2, tzinfo=timezone.utc)


CLI_COMMAND = (
    'import sys; from cloudflare_runner import cli; '
    'from cloudflare_runner_fixture import Fixture; fixture = Fixture(); '
    'fixture.existing = sys.argv[2] == "reconcile"; sys.exit(cli(sys.argv[1:], fixture))'
)


def run_cli(lane, mode, directory):
    caller, executor = socket.socketpair()
    with caller, executor:
        caller.sendall(b'{"password":"{\\"authorization\\":\\"mock-issuer\\"}","otp":null}')
        caller.shutdown(socket.SHUT_WR)
        return subprocess.run(
            [sys.executable, '-B', '-c', CLI_COMMAND, lane, mode, directory],
            cwd=Path(__file__).parent, stdin=executor, capture_output=True, timeout=5,
        )


class FixtureTestCase(unittest.TestCase):
    def setUp(self):
        self.fixture = Fixture()
        self.call, self.listed = runner.cloudflare('mock-issuer', self.fixture)

    def private_store(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        directory = os.path.realpath(work.name)
        fd = open_store(directory)
        self.addCleanup(os.close, fd)
        return directory, fd


class CloudflareWorkflowTest(FixtureTestCase):
    def test_r2_preflight_is_read_only_and_issuance_pins_one_bucket(self):
        records = []
        scope = runner.r2_preflight(self.call, self.listed)
        self.assertTrue(all(method == 'GET' for method, *_ in self.fixture.calls))
        runner.issue_r2(self.call, scope, records.append, NOW)
        bucket = f'com.cloudflare.edge.r2.bucket.{runner.ACCOUNT}_default_{runner.BUCKET}'
        policy = {'effect': 'allow', 'permission_groups': [{'id': PERMISSION}], 'resources': {bucket: '*'}}
        self.assertEqual(self.fixture.calls[-1], ('POST', '/tokens', {
            'name': runner.R2_NAME, 'expires_on': '2027-03-02T00:00:00Z', 'policies': [policy],
        }))
        self.assertEqual(records[0]['secretAccessKey'], hashlib.sha256(R2_VALUE.encode()).hexdigest())
        self.assertNotIn(R2_VALUE, json.dumps(records))

    def test_duplicate_tokens_stop_before_writes(self):
        self.fixture.existing = True
        with self.assertRaises(ValueError):
            runner.r2_preflight(self.call, self.listed)
        with self.assertRaises(ValueError):
            runner.access_preflight(self.listed)
        self.assertTrue(all(method == 'GET' for method, *_ in self.fixture.calls))

    def test_r2_rejects_broadened_provider_response_and_revokes_orphan(self):
        self.fixture.wrong_scope = True
        with self.assertRaises(ValueError):
            runner.issue_r2(self.call, runner.r2_preflight(self.call, self.listed), self.fail, NOW)
        self.assertEqual(self.fixture.calls[-1], ('DELETE', f'/tokens/{TOKEN_ID}', None))

    def test_access_store_receives_one_route_bound_credentials_pair(self):
        records = []
        runner.access_preflight(self.listed)
        self.assertEqual([method for method, *_ in self.fixture.calls], ['GET', 'GET'])
        runner.issue_access(self.call, records.append)
        request = next(
            body for method, path, body in self.fixture.calls if method == 'POST' and path == '/access/apps'
        )
        self.assertEqual(request['domain'], runner.ROUTE)
        self.assertEqual(request['policies'][0]['include'], [{'service_token': {'token_id': ACCESS_TOKEN_ID}}])
        self.assertEqual(records[0]['access'], {'id': 'fixture.access', 'secret': ACCESS_VALUE})

    def assert_access_rolled_back(self, wrong_scope):
        def lost_sink(_value):
            raise OSError()

        self.fixture.wrong_scope = wrong_scope
        with self.assertRaises((ValueError, OSError)):
            runner.issue_access(self.call, lost_sink)
        self.assertEqual(self.fixture.calls[-2:], [
            ('DELETE', f'/access/service_tokens/{ACCESS_TOKEN_ID}', None),
            ('DELETE', f'/access/apps/{ACCESS_APP_ID}', None),
        ])

    def test_access_wrong_route_or_failed_sink_revokes_token_before_deleting_app(self):
        for wrong_scope in (True, False):
            with self.subTest(wrong_scope=wrong_scope):
                self.assert_access_rolled_back(wrong_scope)
        self.fixture.expiry = (datetime.now(timezone.utc) + timedelta(days=91)).isoformat()
        with self.assertRaises(ValueError):
            runner.issue_access(self.call, self.fail)
        self.assertEqual(self.fixture.calls[-1], ('DELETE', f'/access/service_tokens/{ACCESS_TOKEN_ID}', None))



class CloudflareRecordTest(FixtureTestCase):
    def test_private_record_is_write_once_and_does_not_follow_links(self):
        directory, fd = self.private_store()
        write_record(fd, 'credential.json', {'fixture': 'value'})
        path = Path(directory) / 'credential.json'
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        with self.assertRaises(ValueError):
            write_record(fd, path.name, {'fixture': 'replacement'})
        self.assertEqual(json.loads(path.read_text()), {'fixture': 'value'})
        (Path(directory) / 'link.json').symlink_to(path)
        with self.assertRaises(ValueError):
            write_record(fd, 'link.json', {})

    def test_interrupted_issuance_blocks_retry_until_reconciled(self):
        def interrupted():
            raise TimeoutError()

        directory, fd = self.private_store()
        record = runner.R2_RECORD
        with self.assertRaises(TimeoutError):
            runner.issue_once(fd, record, 'r2', interrupted)
        marker = Path(directory) / (record + '.pending')
        self.assertEqual(json.loads(marker.read_text()), {'account': runner.ACCOUNT, 'lane': 'r2'})
        with self.assertRaises(ValueError):
            runner.issue_once(fd, record, 'r2', self.fail)
        marker.unlink()
        self.fixture.wrong_scope = True
        scope = runner.r2_preflight(self.call, self.listed)
        with self.assertRaises(ValueError):
            runner.issue_once(fd, record, 'r2', lambda: runner.issue_r2(self.call, scope, self.fail, NOW))
        self.assertFalse(marker.exists())
        runner.issue_once(fd, record, 'r2', lambda: write_record(fd, record, {'fixture': True}))
        self.assertFalse(marker.exists())

    def test_cli_uses_private_socket_for_issuance_and_reconciliation(self):
        with tempfile.TemporaryDirectory() as work:
            directory = os.path.realpath(work)
            cases = [
                ('r2', 'issue', None), ('r2', 'reconcile', {'tokenIds': [TOKEN_ID]}),
                ('access', 'reconcile', {'tokenIds': [ACCESS_TOKEN_ID], 'appIds': [ACCESS_APP_ID]}),
            ]
            for lane, mode, ids in cases:
                result = run_cli(lane, mode, directory)
                self.assertEqual(result.returncode, 0)
                self.assertEqual(result.stderr, b'')
                self.assertEqual(result.stdout if ids is None else json.loads(result.stdout), b'' if ids is None else ids)


if __name__ == '__main__':
    unittest.main()
