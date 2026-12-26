"""A single isolated TEST lane. All secret inputs and bindings stay in memory."""
import contextlib
import json
import os
import re
import secrets
import signal
import sys
import time
from pathlib import Path
import urllib.error
import urllib.request

BASE = 'https://api.cloudflare.com/client/v4/accounts/' + os.environ['CLOUDFLARE_ACCOUNT_ID']
HOST = 'pb-mac.novaylo.com'
SCRIPT = 'pf-jtyqcq-4657'
WORKER = '/workers/scripts/' + SCRIPT
GRANTS = 'pf-grants-jtyqcq'


def api(path, method='GET', body=None, mime='application/json'):
    payload = json.dumps(body).encode() if body is not None and not isinstance(body, bytes) else body
    headers = {'X-Auth-Email': os.environ['CLOUDFLARE_EMAIL'], 'X-Auth-Key': os.environ['CLOUDFLARE_API_KEY'],
               'Content-Type': mime}
    req = urllib.request.Request(BASE + path, method=method, data=payload, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=25) as response:
            data = json.load(response)
    except urllib.error.HTTPError as error:
        codes = [item.get('code') for item in json.load(error).get('errors', [])]
        print('API failure', method, path.split('/')[1], error.code, codes, flush=True)
        raise
    if not data['success']:
        raise RuntimeError()
    return data['result']


def upload(source, bindings, path, extra):
    meta = {'main_module': 'index.js', 'compatibility_date': '2026-10-12',
            'bindings': [{'type': 'secret_text', 'name': key, 'text': value} for key, value in bindings.items()]}
    meta['bindings'].append(extra)
    boundary = secrets.token_hex(24)
    parts = [f'--{boundary}', 'Content-Disposition: form-data; name="metadata"',
             'Content-Type: application/json', '', json.dumps(meta), f'--{boundary}',
             'Content-Disposition: form-data; name="index.js"; filename="index.js"',
             'Content-Type: application/javascript+module', '', source, f'--{boundary}--', '']
    api(path, 'PUT', '\r\n'.join(parts).encode(), 'multipart/form-data; boundary=' + boundary)


def route(path, row, add):
    config = api(path)['config']
    rules = config['ingress']
    if add:
        index = next(i for i, item in enumerate(rules) if item.get('hostname') == HOST)
        assert rules[index]['service'] == 'http://127.0.0.1:18441'
        assert not any(i.get('path') == row['path'] for i in rules)
        rules.insert(index, row)
    else:
        if row not in rules:
            assert not any(i.get('path') == row['path'] for i in rules)
            return
        rules.remove(row)
    api(path, 'PUT', {'config': config})
    current = api(path)['config']['ingress']
    assert (row in current) == add
    assert any(r.get('hostname') == HOST and r.get('service') == 'http://127.0.0.1:18441' for r in current)


def grants(plan, cleanup):
    database = '/d1/database'
    path = '/workers/scripts/' + GRANTS
    assert not api(database + '?name=' + GRANTS)
    identifier = api(database, 'POST', {'name': GRANTS})['uuid']
    assert re.fullmatch('[a-f0-9-]{36}', identifier)
    db = database + '/' + identifier
    cleanup.callback(api, db, 'DELETE')
    sql = Path('packages/hub/db/migrations/0011-cloud-grants.sql').read_text()
    for statement in sql.split('-- rollback:')[0].split(';'):
        if statement.strip():
            api(db + '/query', 'POST', {'sql': statement})
    end = str(int(time.time() + 720) * 1000)
    seed = secrets.token_hex(32)

    def publish(keys):
        a, b = keys['signingKey'], keys['decisionKey']
        assert a != b and all(re.fullmatch('[a-zA-Z0-9_-]{87}', k) for k in [a, b])
        env = dict(END=end, CLOUD_GRANT_SEED=seed, HARNESS_CLOUD_DEVICE_KEY=a, HARNESS_CLOUD_PHONE_KEY=b)
        upload(plan['grants'], env, path, {'type': 'd1', 'name': 'CLOUD_GRANTS', 'id': identifier})

    publish(plan['initial'])
    cleanup.callback(api, path, 'DELETE')
    api(path + '/subdomain', 'POST', {'enabled': True, 'previews_enabled': False})
    return publish


def grant_access(policies, cleanup):
    token = api('/access/service_tokens', 'POST', {'name': SCRIPT, 'duration': '1h'})
    cleanup.callback(api, '/access/service_tokens/' + token['id'], 'DELETE')
    include = {'service_token': {'token_id': token['id']}}
    rule = {'name': SCRIPT, 'decision': 'non_identity', 'precedence': 4,
            'exclude': [], 'require': [], 'include': [include]}
    policy = api(policies, 'POST', rule)
    cleanup.callback(api, policies + '/' + policy['id'], 'DELETE')
    return token


def stage(plan, cleanup):
    assert re.fullmatch('/pf-[a-f0-9]{32}', plan['prefix'])
    assert 20000 < plan['port'] < 60000
    assert not any(s['id'] in (SCRIPT, GRANTS) for s in api('/workers/scripts'))
    publish = grants(plan, cleanup)
    app = next(a for a in api('/access/apps') if a.get('domain') == HOST)
    policies = '/access/apps/' + app['id'] + '/policies'
    tunnel = next(t for t in api('/cfd_tunnel?is_deleted=false') if t['name'] == 'harness-viewer-test-jtyqcq')
    config = '/cfd_tunnel/' + tunnel['id'] + '/configurations'
    token = grant_access(policies, cleanup)
    entry = {'hostname': HOST, 'path': '^' + plan['prefix'] + '/v1/',
             'service': 'http://127.0.0.1:' + str(plan['port'])}
    cleanup.callback(route, config, entry, False)
    route(config, entry, True)
    bindings = dict(plan['bindings'], BROWSER_ACCESS_ID=token['client_id'],
                    BROWSER_ACCESS_SECRET=token['client_secret'], TEST_PREFIX=plan['prefix'])
    upload(plan['source'], bindings, WORKER, {'type': 'service', 'name': 'GRANTS', 'service': GRANTS})
    cleanup.callback(api, WORKER, 'DELETE')
    api(WORKER + '/subdomain', 'POST', {'enabled': True, 'previews_enabled': False})
    print('ready', flush=True)
    return publish


def terminate(*_):
    raise TimeoutError()


if __name__ == '__main__':
    signal.signal(signal.SIGTERM, terminate)
    signal.signal(signal.SIGALRM, terminate)
    signal.alarm(720)
    try:
        with contextlib.ExitStack() as stack:
            publish = stage(json.loads(sys.stdin.readline()), stack)
            line = sys.stdin.readline()
            if line:
                publish(json.loads(line))
                sys.stdin.readline()
        print('clean', flush=True)
    except Exception as error:
        print('failed', type(error).__name__, flush=True)
        sys.exit(1)
