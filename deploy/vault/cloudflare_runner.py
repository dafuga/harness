"""Issue credentials for the approved BuildFlexity and Harness Cloudflare resources."""

import fcntl
import hashlib
import os
import sys
from datetime import datetime, timedelta, timezone

from provider_runner_io import (
    FAILURES, bearer, matches, open_store, private_packet, request, require,
    require_new_record, write_record,
)

ACCOUNT = '4fb6407a1de37e7bc90c5b1254f95dfe'
BASE = f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}'
BUCKET = 'buildflexity-dev-assets'
R2_RECORD = 'buildflexity-dev-r2.json'
R2_POLICY = 'Workers R2 Storage Bucket Item Write'
R2_NAME = 'buildflexity-dev-assets-object-write'
ROUTE = 'tracker-hub-mac.novaylo.com/sync/owner/outgoing-drafts'
ACCESS_NAME = 'harness-hub-outgoing-drafts'
ACCESS_RECORD = 'harness-outgoing-drafts-access.json'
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


def r2_policy(call):
    groups = call('GET', '/tokens/permission_groups')
    matches_scope = [group for group in groups if group['name'] == R2_POLICY]
    require(len(matches_scope) == 1)
    permission_id = resource_id(matches_scope[0])
    return {
        'effect': 'allow',
        'permission_groups': [{'id': permission_id}],
        'resources': {f'com.cloudflare.edge.r2.bucket.{ACCOUNT}_default_{BUCKET}': '*'},
    }


def r2_preflight(call, listed):
    bucket = call('GET', f'/r2/buckets/{BUCKET}')
    require(bucket['name'] == BUCKET and bucket['jurisdiction'] == 'default')
    require(all(token['name'] != R2_NAME for token in listed('/tokens')))
    return r2_policy(call)


def r2_scope(result, expected):
    [policy] = result['policies']
    [permission] = policy['permission_groups']
    return (policy['effect'] == 'allow' and policy['resources'] == expected['resources']
            and permission['id'] == expected['permission_groups'][0]['id'])


def issue_r2(call, policy, store, now):
    expires = (now + timedelta(days=90)).strftime('%Y-%m-%dT%H:%M:%SZ')
    result = call('POST', '/tokens', {'name': R2_NAME, 'policies': [policy], 'expires_on': expires})
    key_id = resource_id(result)
    try:
        require(result['name'] == R2_NAME and result['status'] == 'active' and r2_scope(result, policy))
        require(result['expires_on'] == expires)
        token = result['value']
        require(matches(r'[A-Za-z0-9_-]{40,80}', token))
        store({
            'account': ACCOUNT, 'bucket': BUCKET, 'environment': 'dev',
            'accessKeyId': key_id, 'secretAccessKey': hashlib.sha256(token.encode()).hexdigest(),
            'expiresOn': expires,
        })
    except FAILURES:
        call('DELETE', f'/tokens/{key_id}')
        raise


def access_preflight(listed):
    require(all(token['name'] != ACCESS_NAME for token in listed('/access/service_tokens')))
    for app in listed('/access/apps'):
        hosts = [app.get('domain')]
        hosts.extend(app.get('self_hosted_domains') or [])
        hosts.extend(destination.get('uri') for destination in app.get('destinations') or [])
        require(app['name'] != ACCESS_NAME and ROUTE not in hosts)


def access_payload(token_id):
    return {
        'name': ACCESS_NAME, 'type': 'self_hosted', 'domain': ROUTE,
        'session_duration': '1h',
        'policies': [{
            'name': ACCESS_NAME, 'decision': 'non_identity', 'precedence': 1,
            'include': [{'service_token': {'token_id': token_id}}],
        }],
    }


def access_scope(app, token_id):
    [policy] = app['policies']
    return (app['type'] == 'self_hosted' and app['domain'] == ROUTE and app['name'] == ACCESS_NAME
            and app.get('self_hosted_domains', [ROUTE]) == [ROUTE]
            and all(item.get('uri') == ROUTE and not item.get('overrides') for item in app.get('destinations', []))
            and policy['decision'] == 'non_identity'
            and policy['include'] == [{'service_token': {'token_id': token_id}}]
            and not policy.get('require') and not policy.get('exclude'))


def access_record(token):
    require(token['name'] == ACCESS_NAME and token['enabled'] is True)
    require(matches(r'[A-Za-z0-9.-]{1,253}', token['client_id']))
    require(matches(r'[A-Za-z0-9_-]{16,256}', token['client_secret']))
    return {'id': token['client_id'], 'secret': token['client_secret']}


def issue_access(call, store):
    token = call('POST', '/access/service_tokens', {'name': ACCESS_NAME, 'duration': '2160h'})
    token_id = resource_id(token, ACCESS_ID)
    app_id = None
    try:
        access = access_record(token)
        app_id = resource_id(call('POST', '/access/apps', access_payload(token_id)), ACCESS_ID)
        require(access_scope(call('GET', f'/access/apps/{app_id}'), token_id))
        store({'account': ACCOUNT, 'route': ROUTE, 'tokenId': token_id, 'appId': app_id, 'access': access})
    except FAILURES:
        # Revoke the grant first even if app rollback subsequently fails.
        try:
            call('DELETE', f'/access/service_tokens/{token_id}')
        finally:
            if app_id:
                call('DELETE', f'/access/apps/{app_id}')
        raise


def issue_once(fd, record, lane, operation):
    marker = record + '.pending'
    write_record(fd, marker, {'account': ACCOUNT, 'lane': lane})
    operation()
    os.unlink(marker, dir_fd=fd)


def main(args):
    require(len(args) == 3 and args[0] in ('r2', 'access') and args[1] in ('preflight', 'issue'))
    lane, mode, directory = args
    packet = private_packet()
    require(set(packet) == {'authorization'})
    call, listed = cloudflare(packet['authorization'], request)
    record = R2_RECORD if lane == 'r2' else ACCESS_RECORD
    fd = open_store(directory)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        require_new_record(fd, record)
        require_new_record(fd, record + '.pending')
        policy = r2_preflight(call, listed) if lane == 'r2' else access_preflight(listed)
        if mode == 'issue':
            def store(value):
                write_record(fd, record, value)

            if lane == 'r2':
                issue_once(fd, record, lane, lambda: issue_r2(call, policy, store, datetime.now(timezone.utc)))
            else:
                issue_once(fd, record, lane, lambda: issue_access(call, store))
    finally:
        os.close(fd)


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except FAILURES:
        sys.exit('Cloudflare workflow stopped. Verify provider and store state before any retry.')
