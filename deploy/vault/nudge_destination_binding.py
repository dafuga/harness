"""Verify and privately bind Nudge's conversion signing or Slack credentials."""

import json
import os
import stat
import sys

from provider_runner_io import (
    FAILURES, bearer, matches, open_store, private_packet, request, require,
    require_new_record, write_record,
)

SLACK = 'https://slack.com/api/'
SLACK_RECORD = 'nudge-marketrelay-slack.json'
SIGNING_RECORD = 'nudge-marketrelay-signing.json'


def signing_record(policy, packet):
    require(set(policy) == {'environment', 'product', 'keyId'})
    require(policy['product'] == 'nudge' and policy['environment'] in ('preview', 'production'))
    require(matches(r'[a-z0-9][a-z0-9_-]{0,63}', policy['keyId']))
    require(set(packet) == {'secret'} and matches(r'[!-~]{32,512}', packet['secret']))
    return {**policy, 'secret': packet['secret'],
            'senderBinding': 'MARKETRELAY_INGEST_SECRET',
            'receiverBinding': 'MARKETRELAY_INGEST_SECRETS_JSON'}


def slack_record(policy, packet, transport):
    require(set(policy) == {'environment', 'workspaceId', 'channelId', 'botId'})
    require(policy['environment'] in ('preview', 'production'))
    require(matches(r'T[A-Z0-9]{2,30}', policy['workspaceId']))
    require(matches(r'[CG][A-Z0-9]{2,30}', policy['channelId']))
    require(matches(r'B[A-Z0-9]{2,30}', policy['botId']))
    require(set(packet) == {'botToken'} and matches(r'xoxb-[A-Za-z0-9-]{1,512}', packet['botToken']))
    headers = bearer(packet['botToken'])
    identity = transport('POST', SLACK + 'auth.test', headers, {})
    require(identity['ok'] is True and identity['team_id'] == policy['workspaceId']
            and identity['bot_id'] == policy['botId'])
    result = transport('GET', SLACK + 'conversations.info?channel=' + policy['channelId'], headers, None)
    require(result['ok'] is True)
    conversation = result['channel']
    require(conversation['id'] == policy['channelId'] and conversation['is_private'] is True
            and conversation['is_member'] is True and conversation['is_archived'] is False
            and conversation['is_ext_shared'] is False)
    return {**policy, 'botToken': packet['botToken'],
            'tokenBinding': 'SLACK_BOT_TOKEN', 'channelBinding': 'SLACK_REPORT_CHANNEL_ID'}


def policy_file(path):
    require(os.path.isabs(path) and os.path.realpath(path) == path)
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    with os.fdopen(os.open(path, flags), 'rb') as handle:
        info = os.fstat(handle.fileno())
        require(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid()
                and stat.S_IMODE(info.st_mode) == 0o600 and info.st_nlink == 1)
        raw = handle.read(4097)
    require(0 < len(raw) <= 4096)
    value = json.loads(raw)
    require(isinstance(value, dict))
    return value


def main(args):
    require(len(args) == 3 and args[0] in ('signing', 'slack'))
    binding, policy_path, directory = args
    policy = policy_file(policy_path)
    packet = private_packet()
    name = SIGNING_RECORD if binding == 'signing' else SLACK_RECORD
    fd = open_store(directory)
    try:
        require_new_record(fd, name)
        record = signing_record(policy, packet) if binding == 'signing' else slack_record(policy, packet, request)
        write_record(fd, name, record)
    finally:
        os.close(fd)


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except FAILURES:
        sys.exit('Nudge destination binding refused the input, provider response, or storage target.')
