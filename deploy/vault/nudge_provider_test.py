import json
import os
import socket
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

import nudge_ads_inventory as inventory
import nudge_destination_binding as binding
import provider_runner_io as transport


class NudgeProviderTest(unittest.TestCase):
    def test_google_ad_account_inventory_uses_only_the_pinned_query(self):
        response = {'results': [{'customer': {'id': inventory.GOOGLE_CUSTOMER, 'currencyCode': 'CAD',
                                              'timeZone': 'America/Toronto', 'status': 'ENABLED'}}]}
        packet = {'accessToken': 'mock-oauth', 'developerToken': 'mock-developer'}
        calls = []

        def fake(*args):
            calls.append(args)
            return response

        result = inventory.google_inventory(packet, fake)
        self.assertEqual(result, {'provider': 'google-ads', 'customerId': inventory.GOOGLE_CUSTOMER,
                                  'currency': 'CAD', 'timeZone': 'America/Toronto', 'status': 'ENABLED'})
        self.assertEqual(calls, [
            ('POST', inventory.GOOGLE_URL, {'Authorization': 'Bearer mock-oauth',
                                           'developer-token': 'mock-developer'},
             {'query': inventory.GOOGLE_QUERY}),
        ])
        self.assertNotIn('mock-', json.dumps(result))
        response['results'][0]['customer']['id'] = '0000000000'
        with self.assertRaises(ValueError):
            inventory.google_inventory(packet, fake)
        with self.assertRaises(ValueError):
            inventory.google_inventory({**packet, 'query': 'custom'}, self.fail)

    def test_meta_accounts_must_match_id_and_currency(self):
        packet = {'accessToken': 'mock-meta'}
        response = {'account_id': inventory.META_ACCOUNT, 'currency': 'CAD', 'account_status': 1}

        def fake(method, url, headers, payload):
            self.assertEqual((method, url, payload), ('GET', inventory.META_URL, None))
            self.assertEqual(headers, {'Authorization': 'Bearer mock-meta'})
            return response

        self.assertEqual(inventory.meta_inventory(packet, fake),
                         {'provider': 'meta', 'accountId': inventory.META_ACCOUNT, 'currency': 'CAD', 'status': 1})
        response['currency'] = 'USD'
        with self.assertRaises(ValueError):
            inventory.meta_inventory(packet, fake)

    def test_signing_binding_is_environment_and_product_scoped(self):
        policy = {'product': 'nudge', 'environment': 'preview', 'keyId': 'nudge-preview-1'}
        packet = {'secret': 'synthetic-signing-value-only-for-tests'}
        self.assertEqual(binding.signing_record(policy, packet), {
            **policy, **packet, 'senderBinding': 'MARKETRELAY_INGEST_SECRET',
            'receiverBinding': 'MARKETRELAY_INGEST_SECRETS_JSON',
        })
        with self.assertRaises(ValueError):
            binding.signing_record({**policy, 'product': 'another-product'}, packet)

    def test_slack_binding_verifies_private_local_channel_and_bot_without_sending(self):
        policy = {'environment': 'preview', 'workspaceId': 'TMOCK', 'channelId': 'CMOCK', 'botId': 'BMOCK'}
        packet = {'botToken': 'xoxb-fake-test-token'}
        channel = {'id': 'CMOCK', 'is_private': True, 'is_member': True, 'is_archived': False, 'is_ext_shared': False}
        calls = []

        def fake(method, url, _headers, payload):
            calls.append((method, url, payload))
            if url.endswith('auth.test'):
                return {'ok': True, 'team_id': 'TMOCK', 'bot_id': 'BMOCK'}
            return {'ok': True, 'channel': channel}

        result = binding.slack_record(policy, packet, fake)
        self.assertEqual(calls, [('POST', binding.SLACK + 'auth.test', {}),
                                 ('GET', binding.SLACK + 'conversations.info?channel=CMOCK', None)])
        self.assertEqual(result['channelBinding'], 'SLACK_REPORT_CHANNEL_ID')
        self.assertEqual(result['tokenBinding'], 'SLACK_BOT_TOKEN')
        with self.assertRaises(ValueError):
            binding.slack_record({**policy, 'workspaceId': 'TOTHER'}, packet, fake)
        channel['is_ext_shared'] = True
        with self.assertRaises(ValueError):
            binding.slack_record(policy, packet, fake)

    def test_shared_transport_never_follows_redirects(self):
        with patch.object(transport.urllib.request, 'build_opener') as build:
            response = HTTPError(inventory.META_URL, 302, 'redirect', None, None)
            build.return_value.open.side_effect = response
            with self.assertRaises(HTTPError):
                transport.request('GET', inventory.META_URL, {'Authorization': 'Bearer mock-meta'})
            no_redirect = build.call_args.args[1]
            self.assertIsNone(no_redirect.redirect_request(None, None, 302, '', {}, 'https://other.invalid'))
            self.assertEqual(build.return_value.open.call_count, 1)

    def test_scoped_broker_packet_goes_from_child_stdin_to_private_record(self):
        helper = (
            'import os, sys; from provider_runner_io import open_store, private_packet, write_record; '
            'fd = open_store(sys.argv[1]); '
            'write_record(fd, "fixture.json", private_packet()); os.close(fd)'
        )
        packet = {'accessToken': 'entirely-synthetic-credential'}
        release = json.dumps({'password': json.dumps(packet), 'otp': None}).encode()
        with tempfile.TemporaryDirectory() as work:
            directory = os.path.realpath(work)
            command = [sys.executable, '-B', '-c', helper, directory]
            reader, writer = socket.socketpair()
            with reader, writer:
                writer.sendall(release)
                writer.shutdown(socket.SHUT_WR)
                run = subprocess.run(command, cwd=Path(__file__).parent, stdin=reader,
                                     capture_output=True, timeout=5, check=False)
            self.assertEqual(run.returncode, 0)
            self.assertEqual(run.stdout + run.stderr, b'')
            path = Path(directory) / 'fixture.json'
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            self.assertEqual(json.loads(path.read_text()), packet)


if __name__ == '__main__':
    unittest.main()
