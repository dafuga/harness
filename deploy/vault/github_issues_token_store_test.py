"""Offline canary for the private GitHub Issues token store."""

import io
import os
import subprocess
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

import github_issues_token_store as store


DUMMY = b'github_pat_' + b'DummyFixture_' * 4


class FragmentedInput(io.BytesIO):
    def readinto(self, buffer):
        with memoryview(buffer)[:len(DUMMY)] as chunk:
            return super().readinto(chunk)


class GithubIssuesTokenStoreTest(unittest.TestCase):
    def test_dummy_private_pipe_and_status_only(self):
        with tempfile.TemporaryDirectory() as directory:
            writer = Path(directory) / 'gcloud'
            writer.write_text(
                '#!/usr/bin/env python3\n'
                'import os, sys\n'
                'assert sys.argv[1:] == ["secrets", "versions", "add", '
                '"buildflexity-slack-qa-github-issues-token", "--data-file=-", '
                '"--project=buildflexity-app", "--quiet", "--format=none", '
                '"--verbosity=none", "--no-log-http"]\n'
                'assert os.environ["CLOUDSDK_CORE_LOG_HTTP"] == "false"\n'
                'assert os.environ["CLOUDSDK_CORE_DISABLE_FILE_LOGGING"] == "true"\n'
                'assert os.environ["CLOUDSDK_API_ENDPOINT_OVERRIDES_SECRETMANAGER"] == '
                '"https://secretmanager.googleapis.com/"\n'
                'value = sys.stdin.buffer.read()\n'
                'assert value == b"github_pat_" + b"DummyFixture_" * 4\n'
                'sys.stdout.buffer.write(value)\n'
                'sys.stderr.buffer.write(value)\n',
                encoding='utf-8',
            )
            os.chmod(writer, 0o700)
            receipt = []
            output, errors = io.StringIO(), io.StringIO()
            with patch.object(store, 'GCLOUD', str(writer)), patch.object(
                store, 'github_status', side_effect=self.check_dummy_status
            ) as verify, redirect_stdout(output), redirect_stderr(errors):
                self.assertEqual(store.deliver(io.BytesIO(DUMMY), receipt.append), 0)
            self.assertEqual(receipt, ['stored; GitHub API HTTP 200'])
            self.assertEqual(output.getvalue(), '')
            self.assertEqual(errors.getvalue(), '')
            self.assertFalse(any(verify.call_args.args[0]))

    def check_dummy_status(self, credential):
        self.assertEqual(credential, DUMMY)
        return 200

    def test_invalid_input_never_calls_gcloud_or_github(self):
        for invalid in (b'', DUMMY + b'\n', DUMMY * 4, b'other' * 15):
            with self.subTest(length=len(invalid)), patch.object(
                store, 'store_token'
            ) as writer, patch.object(store, 'github_status') as api:
                self.assertEqual(store.deliver(io.BytesIO(invalid), lambda _: None), 1)
                writer.assert_not_called()
                api.assert_not_called()

    def test_valid_first_chunk_with_trailing_bytes_is_rejected(self):
        with patch.object(store, 'store_token') as writer, patch.object(
            store, 'github_status', return_value=200
        ) as api:
            stream = FragmentedInput(DUMMY + b'\n')
            self.assertEqual(store.deliver(stream, lambda _: None), 1)
            writer.assert_not_called()
            api.assert_not_called()

    def test_valid_fragmented_input_is_read_to_eof(self):
        with patch.object(store, 'store_token') as writer, patch.object(
            store, 'github_status', return_value=200
        ):
            stream = FragmentedInput(DUMMY + b'Extra')
            self.assertEqual(store.deliver(stream, lambda _: None), 0)
            self.assertEqual(stream.tell(), len(DUMMY) + 5)
            writer.assert_called_once()

    def test_failed_store_has_no_secret_in_receipt(self):
        with patch.object(
            store, 'store_token',
            side_effect=subprocess.CalledProcessError(1, 'writer', stderr=DUMMY),
        ), patch.object(store, 'github_status', return_value=200):
            receipt = []
            self.assertEqual(store.deliver(io.BytesIO(DUMMY), receipt.append), 1)
            self.assertEqual(
                receipt, ['storage unconfirmed; check provider and Secret Manager state before retrying'],
            )

    def test_failed_verification_never_writes(self):
        for status, expected in ((401, 'GitHub API HTTP 401'), (None, 'GitHub API status unavailable')):
            with self.subTest(status=status), patch.object(
                store, 'store_token'
            ) as writer, patch.object(store, 'github_status', return_value=status):
                receipt = []
                self.assertEqual(store.deliver(io.BytesIO(DUMMY), receipt.append), 2)
                self.assertEqual(receipt, [expected])
                writer.assert_not_called()

    def test_github_probe_refuses_redirects_and_wrong_owner(self):
        for status, body in ((302, b''), (200, b'{"login":"other"}')):
            with self.subTest(status=status), patch.object(store.http.client, 'HTTPSConnection') as api:
                connection = api.return_value
                response = connection.getresponse.return_value.__enter__.return_value
                response.status = status
                response.read.return_value = body
                self.assertEqual(store.github_status(DUMMY), status if status == 302 else None)
                api.assert_called_once_with('api.github.com', timeout=store.TIMEOUT)
                connection.request.assert_called_once()
                connection.close.assert_called_once()


if __name__ == '__main__':
    unittest.main()
