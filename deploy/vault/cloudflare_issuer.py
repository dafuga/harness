"""Mint a bounded issuer for one scoped broker action, then revoke it."""

import json
import os
import signal
import subprocess
import sys
from datetime import datetime, timedelta, timezone

from cloudflare_api import ACCOUNT, HEX_ID, cloudflare, resource_id, revoke
from cloudflare_runner import ACCESS_RECORD, BUCKET, R2_POLICY, R2_RECORD, RUNNER_FAILURES, run_lane
from provider_runner_io import matches, open_store, private_packet, request, require, require_new_record, write_record

ACCOUNT_SCOPE = 'com.cloudflare.api.account'
BUCKET_SCOPE = 'com.cloudflare.edge.r2.bucket'
ACCOUNT_RESOURCE = f'{ACCOUNT_SCOPE}.{ACCOUNT}'
BUCKET_RESOURCE = f'{BUCKET_SCOPE}.{ACCOUNT}_default_{BUCKET}'
ISSUER_SCOPE = {
    'r2': ((ACCOUNT_SCOPE, ACCOUNT_RESOURCE, ('Account API Tokens Write', 'Workers R2 Storage Read')),
           (BUCKET_SCOPE, BUCKET_RESOURCE, (R2_POLICY,))),
    'access': ((ACCOUNT_SCOPE, ACCOUNT_RESOURCE, ('Access: Service Tokens Write', 'Access: Apps and Policies Write')),),
}


def permission(groups, name, scope):
    choices = [group for group in groups if group['name'] == name and scope in group['scopes']]
    require(len(choices) == 1 and choices[0].get('is_selectable') is not False)
    return {'id': resource_id(choices[0])}


def issuer_policies(call, lane):
    groups = call('GET', '/tokens/permission_groups')
    return [{'effect': 'allow', 'resources': {resource: '*'},
             'permission_groups': [permission(groups, name, scope) for name in names]}
            for scope, resource, names in ISSUER_SCOPE[lane]]


def policy_identity(policies):
    return sorted((policy['effect'], sorted(policy['resources'].items()),
                   sorted(resource_id(group) for group in policy['permission_groups'])) for policy in policies)


def issue_with_issuer(issuer, bootstrap, destination, use):
    lane, now = issuer
    call, listed = bootstrap
    fd, bootstrap_id = destination
    identity = call('GET', '/tokens/verify')
    require(resource_id(identity) == bootstrap_id and identity['status'] == 'active')
    name = f'cloudflare-personal-{lane}-issuer'
    marker = name + '.pending'
    require_new_record(fd, marker)
    require(all(token['name'] != name for token in listed('/tokens')))
    policy = issuer_policies(call, lane)
    expires = (now + timedelta(minutes=10)).strftime('%Y-%m-%dT%H:%M:%SZ')
    write_record(fd, marker, {'account': ACCOUNT, 'name': name, 'expiresOn': expires})
    os.fsync(fd)
    token_id = None
    try:
        token = call('POST', '/tokens', {'name': name, 'policies': policy, 'expires_on': expires})
        candidate = resource_id(token)
        require(candidate != bootstrap_id)
        token_id = candidate
        require(token['name'] == name and token['status'] == 'active' and token['expires_on'] == expires)
        require(policy_identity(token['policies']) == policy_identity(policy))
        value = token.pop('value')
        require(matches(r'[A-Za-z0-9_-]{40,80}', value))
        return use(value)
    finally:
        if token_id is not None:
            revoke(call, '/tokens', token_id)
            os.unlink(marker, dir_fd=fd)
            os.fsync(fd)


def store_in_vault(command, authorization):
    # The writer seals the login to the paired phone and requires its stored receipt.
    packet = json.dumps({'authorization': authorization}).encode()
    allowed_env = ('HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'TMPDIR')
    env = {key: os.environ[key] for key in allowed_env if key in os.environ}
    result = subprocess.run(
        command, input=packet, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=env, timeout=305,
    )
    require(result.returncode == 0)


def main(args):
    require(len(args) == 6)
    lane, directory, bootstrap_id, node, writer, mode = args
    require(lane in ISSUER_SCOPE and mode in ('add', 'update') and matches(HEX_ID, bootstrap_id))
    require(all(os.path.isabs(path) and os.path.isfile(path) for path in (node, writer)))
    packet = private_packet()
    require(set(packet) == {'authorization'})
    bootstrap = cloudflare(packet['authorization'], request)

    def use(authorization):
        store_in_vault([node, writer, lane, mode], authorization)
        run_lane(lane, 'issue', directory, cloudflare(authorization, request))

    fd = open_store(directory)
    try:
        record = R2_RECORD if lane == 'r2' else ACCESS_RECORD
        require_new_record(fd, record)
        require_new_record(fd, record + '.pending')
        issue_with_issuer((lane, datetime.now(timezone.utc)), bootstrap, (fd, bootstrap_id), use)
    finally:
        os.close(fd)


def terminate(_signum, _frame):
    # Unwind through issuer revocation when the broker cancels the command.
    raise SystemExit(1)


if __name__ == '__main__':
    signal.signal(signal.SIGTERM, terminate)
    signal.signal(signal.SIGINT, terminate)
    try:
        main(sys.argv[1:])
    except RUNNER_FAILURES + (subprocess.SubprocessError,):
        sys.exit(1)
