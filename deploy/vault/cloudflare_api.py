"""Bound Cloudflare account transport shared by the Vault workflows."""

from provider_runner_io import bearer, matches, require

ACCOUNT = '4fb6407a1de37e7bc90c5b1254f95dfe'
BASE = f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}'
HEX_ID = r'[0-9a-f]{32}'
ACCESS_ID = r'[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}'
PAGE_SIZE = 50


def cloudflare(authorization, transport):
    headers = bearer(authorization)

    def call(method, path, payload=None):
        return reply(method, path, payload)['result']

    def reply(method, path, payload=None):
        response = transport(method, BASE + path, headers, payload)
        require(response['success'] is True)
        return response

    def listed(path):
        total = None
        seen = 0
        for page in range(1, 21):
            envelope = reply('GET', f'{path}?page={page}&per_page={PAGE_SIZE}')
            result = envelope['result']
            info = envelope['result_info']
            require(isinstance(result, list) and len(result) <= PAGE_SIZE and info['page'] == page)
            require(info['count'] == len(result) and info['per_page'] == PAGE_SIZE)
            if total is None:
                total = info['total_count']
            require(type(total) is int and info['total_count'] == total and total >= seen + len(result))
            seen += len(result)
            yield from result
            if seen == total:
                return
            require(len(result) == PAGE_SIZE)
        raise ValueError('Cloudflare inventory exceeds the reviewed limit.')

    return call, listed


def resource_id(resource, pattern=HEX_ID):
    value = resource['id']
    require(matches(pattern, value))
    return value


def revoke(call, path, identifier):
    require(call('DELETE', f'{path}/{identifier}')['id'] == identifier)
