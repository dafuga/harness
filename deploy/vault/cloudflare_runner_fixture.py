"""Mock Cloudflare provider shared by the runner tests and their CLI child process."""

from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlsplit

import cloudflare_runner as runner

TOKEN_ID = '1' * 32
ACCESS_TOKEN_ID = '11223344-2222-4333-8444-555555555555'
ACCESS_APP_ID = '55667788-2222-4333-8444-555555555555'
PERMISSION = '3' * 32
ACCESS_VALUE = 'fixture-access-secret'
R2_VALUE = 'fixture-r2-token-' + 'a' * 24

class Fixture:
    def __init__(self):
        self.calls = []
        self.wrong_scope = False
        self.existing = False
        self.expiry = (datetime.now(timezone.utc) + timedelta(days=89)).isoformat()

    def __call__(self, method, url, headers, payload):
        assert url.startswith(runner.BASE)
        assert headers == {'Authorization': 'Bearer mock-issuer'}
        location = urlsplit(url.removeprefix(runner.BASE))
        path = location.path
        self.calls.append((method, path, payload))
        result = self.response(method, path, payload)
        envelope = {'success': True, 'result': result}
        if location.query:
            page = int(parse_qs(location.query)['page'][0])
            envelope['result_info'] = {
                'count': len(result), 'total_count': len(result), 'page': page, 'per_page': runner.PAGE_SIZE,
            }
        return envelope

    def response(self, method, path, payload):
        if method == 'DELETE':
            return {'id': path.rsplit('/', 1)[-1]}
        if path == f'/r2/buckets/{runner.BUCKET}':
            return {'name': runner.BUCKET, 'jurisdiction': 'default'}
        if path == '/tokens/permission_groups':
            return [{'id': PERMISSION, 'name': runner.R2_POLICY}]
        if path == '/tokens':
            return self.tokens(method, payload)
        if path == '/access/service_tokens':
            return self.access_token(method)
        if path == '/access/apps':
            if method == 'GET':
                return [{'id': ACCESS_APP_ID, 'name': runner.ACCESS_NAME}] if self.existing else []
            return {'id': ACCESS_APP_ID}
        assert path == f'/access/apps/{ACCESS_APP_ID}'
        result = runner.access_payload(ACCESS_TOKEN_ID)
        if self.wrong_scope:
            result['domain'] = 'tracker-hub-mac.novaylo.com'
        return result

    def tokens(self, method, payload):
        if method == 'GET':
            return [{'id': TOKEN_ID, 'name': runner.R2_NAME, 'value': R2_VALUE}] if self.existing else []
        if self.wrong_scope:
            payload = {**payload, 'policies': [{**payload['policies'][0], 'resources': {'*': '*'}}]}
        return {**payload, 'id': TOKEN_ID, 'status': 'active', 'value': R2_VALUE}

    def access_token(self, method):
        if method == 'GET':
            return [{'id': ACCESS_TOKEN_ID, 'name': runner.ACCESS_NAME}] if self.existing else []
        return {'id': ACCESS_TOKEN_ID, 'name': runner.ACCESS_NAME, 'enabled': True,
                'client_id': 'fixture.access', 'client_secret': ACCESS_VALUE,
                'expires_at': self.expiry}
