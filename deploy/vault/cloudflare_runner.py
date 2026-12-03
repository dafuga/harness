"""Issue credentials for the approved BuildFlexity and Harness Cloudflare resources."""

import fcntl
import hashlib
import json
import os
import sys
from datetime import datetime, timedelta, timezone

from cloudflare_api import ACCOUNT, ACCESS_ID, BASE as BASE, HEX_ID, PAGE_SIZE as PAGE_SIZE, cloudflare, resource_id, revoke
from provider_runner_io import (
    FAILURES, matches, open_store, private_packet, request, require,
    require_new_record, write_record,
)

BUCKET = 'buildflexity-dev-assets'
R2_RECORD = 'buildflexity-dev-r2.json'
R2_POLICY = 'Workers R2 Storage Bucket Item Write'
R2_NAME = 'buildflexity-dev-assets-object-write'
ROUTE = 'tracker-hub-mac.novaylo.com/sync/owner/outgoing-drafts'
ACCESS_NAME = 'harness-hub-outgoing-drafts'
ACCESS_RECORD = 'harness-outgoing-drafts-access.json'


# Every failure the provider, store and sink can raise; the CLI turns them into a bare exit status.
RUNNER_FAILURES = FAILURES + (LookupError, RuntimeError)


class RolledBack(ValueError):
    """The provider confirmed deletion of every resource created by this attempt."""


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
    key_id = None
    try:
        result = call('POST', '/tokens', {'name': R2_NAME, 'policies': [policy], 'expires_on': expires})
        key_id = resource_id(result)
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
        if key_id is None:
            raise
        revoke(call, '/tokens', key_id)
        raise RolledBack() from None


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
    expires = datetime.fromisoformat(token['expires_at'].replace('Z', '+00:00'))
    require(expires.utcoffset() is not None)
    remaining = expires - datetime.now(timezone.utc)
    require(timedelta(0) < remaining <= timedelta(days=90, minutes=1))
    require(matches(r'[A-Za-z0-9.-]{1,253}', token['client_id']))
    require(matches(r'[A-Za-z0-9_-]{16,256}', token['client_secret']))
    return {'id': token['client_id'], 'secret': token['client_secret']}


def issue_access(call, store):
    token_id = app_id = None
    attempted_app = False
    try:
        token = call('POST', '/access/service_tokens', {'name': ACCESS_NAME, 'duration': '2160h'})
        token_id = resource_id(token, ACCESS_ID)
        access = access_record(token)
        attempted_app = True
        app_id = resource_id(call('POST', '/access/apps', access_payload(token_id)), ACCESS_ID)
        require(access_scope(call('GET', f'/access/apps/{app_id}'), token_id))
        store({'account': ACCOUNT, 'route': ROUTE, 'tokenId': token_id, 'appId': app_id, 'access': access})
    except FAILURES:
        # Revoke the grant first even if app rollback subsequently fails.
        try:
            if token_id is None:
                raise
            revoke(call, '/access/service_tokens', token_id)
        finally:
            if app_id:
                revoke(call, '/access/apps', app_id)
        if attempted_app and app_id is None:
            raise
        raise RolledBack() from None


def issue_once(fd, record, lane, operation):
    marker = record + '.pending'
    write_record(fd, marker, {'account': ACCOUNT, 'lane': lane})
    os.fsync(fd)
    try:
        operation()
    except RolledBack:
        require_new_record(fd, record)
        os.unlink(marker, dir_fd=fd)
        os.fsync(fd)
        raise
    os.unlink(marker, dir_fd=fd)
    os.fsync(fd)


def reconcile(lane, listed):
    def ids(path, name, pattern):
        return [resource_id(item, pattern) for item in listed(path) if item['name'] == name]

    if lane == 'r2':
        return {'tokenIds': ids('/tokens', R2_NAME, HEX_ID)}
    return {'tokenIds': ids('/access/service_tokens', ACCESS_NAME, ACCESS_ID),
            'appIds': ids('/access/apps', ACCESS_NAME, ACCESS_ID)}


def run_lane(lane, mode, directory, provider):
    call, listed = provider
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


def cli(args, transport=request):
    try:
        require(len(args) == 3 and args[0] in ('r2', 'access') and args[1] in ('preflight', 'issue', 'reconcile'))
        lane, mode, directory = args
        packet = private_packet()
        require(set(packet) == {'authorization'})
        provider = cloudflare(packet['authorization'], transport)
        if mode == 'reconcile':
            print(json.dumps(reconcile(lane, provider[1])))
        else:
            run_lane(lane, mode, directory, provider)
        return 0
    except RUNNER_FAILURES:
        # Provider and sink errors may include credentials. Exit status is the receipt.
        return 1


if __name__ == '__main__':
    sys.exit(cli(sys.argv[1:]))
