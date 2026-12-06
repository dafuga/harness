"""Installation-scoped Telegram API driver. Private credential in, filtered Bot API data out."""

import json
import os
import re
import sys
import urllib.request

from slack_binding import read_private

ORIGIN = 'https://api.telegram.org'
MAX_RESPONSE = 2 * 1024 * 1024
USERNAME = re.compile(r'[A-Za-z0-9_]{5,32}\Z')
TOKEN = re.compile(r'[0-9]{1,16}:[A-Za-z0-9_-]{20,128}\Z')
FORWARDED = ('message_id', 'message_thread_id', 'text', 'entities')


class DriverError(Exception):
    """Fixed exception text, safe for a script runner."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        return None


def load_binding(root):
    if not os.path.isabs(root):
        raise DriverError('Invalid Telegram binding.')
    binding = json.loads(read_private(os.path.join(root, 'binding.json'), 8192))
    token = read_private(os.path.join(root, 'bot.token'), 256).decode('ascii').strip()
    if set(binding) != {'bot_id', 'username', 'groups'} or not TOKEN.fullmatch(token):
        raise DriverError('Invalid Telegram binding.')
    if str(binding['bot_id']) != token.split(':')[0] or not USERNAME.fullmatch(binding['username']):
        raise DriverError('Invalid Telegram bot identity.')
    if not binding['groups'] or not all(type(group) is int and group < 0 for group in binding['groups']):
        raise DriverError('Invalid Telegram group scope.')
    return binding, token


def request_body(packet, groups):
    if set(packet) != {'method', 'body'} or not isinstance(packet['body'], dict):
        raise DriverError('Invalid Telegram request.')
    method, body = packet['method'], packet['body']
    if method == 'getMe' and not body:
        return method, {}
    if method == 'getUpdates' and set(body) == {'offset', 'timeout', 'allowed_updates'}:
        offset = body['offset']
        if type(offset) is int and offset >= 0 and body['allowed_updates'] == ['message']:
            return method, {'offset': offset, 'timeout': 23, 'allowed_updates': ['message']}
    if method == 'sendMessage':
        return method, send_body(body, groups)
    raise DriverError('Invalid Telegram request.')


def send_body(body, groups):
    if set(body) - {'chat_id', 'text', 'message_thread_id', 'reply_parameters'}:
        raise DriverError('Unsupported Telegram send fields.')
    chat_id, text = body.get('chat_id'), body.get('text')
    if type(chat_id) is not int or chat_id not in groups:
        raise DriverError('Telegram destination is outside scope.')
    if not isinstance(text, str) or not text.strip() or len(text) > 4096:
        raise DriverError('Invalid Telegram message.')
    if 'message_thread_id' in body and not positive(body['message_thread_id']):
        raise DriverError('Invalid Telegram topic.')
    if 'reply_parameters' in body:
        reply = body['reply_parameters']
        if not isinstance(reply, dict) or set(reply) != {'message_id'} or not positive(reply['message_id']):
            raise DriverError('Invalid Telegram reply.')
    return body


def positive(value):
    return type(value) is int and value > 0


def provider_call(method, body, token):
    request = urllib.request.Request(
        f'{ORIGIN}/bot{token}/{method}', method='POST',
        data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'},
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect)
    try:
        with opener.open(request, timeout=26) as response:
            data = response.read(MAX_RESPONSE + 1)
        if len(data) > MAX_RESPONSE:
            raise DriverError('Telegram response exceeded the limit.')
        payload = json.loads(data)
    except (OSError, ValueError):
        raise DriverError('Telegram transport unavailable.') from None
    if not isinstance(payload, dict) or payload.get('ok') is not True or 'result' not in payload:
        raise DriverError('Telegram request was refused.')
    return payload['result']


def identity(bot, binding):
    if bot.get('id') != binding['bot_id'] or bot.get('is_bot') is not True:
        raise DriverError('Telegram bot identity mismatch.')
    if bot.get('username', '').lower() != binding['username'].lower():
        raise DriverError('Telegram bot identity mismatch.')
    return {'id': bot['id'], 'is_bot': True, 'username': bot['username']}


def author(source):
    return {key: source[key] for key in ('id', 'is_bot') if key in source}


def incoming_message(message, groups):
    chat = message.get('chat', {})
    if chat.get('id') not in groups or chat.get('type') not in ('group', 'supergroup'):
        return None
    fields = {name: message[name] for name in FORWARDED if name in message}
    if 'entities' in fields:
        fields['entities'] = [
            {key: entity[key] for key in ('type', 'offset', 'length') if key in entity}
            for entity in fields['entities']
        ]
    fields['chat'] = {'id': chat['id'], 'type': chat['type']}
    fields['from'] = author(message.get('from', {}))
    if 'sender_chat' in message:
        fields['sender_chat'] = True
    if 'reply_to_message' in message:
        fields['reply_to_message'] = {'from': author(message['reply_to_message'].get('from', {}))}
    return fields


def incoming_updates(result, groups):
    updates = []
    for update in result:
        entry = {'update_id': update['update_id']}
        message = incoming_message(update.get('message', {}), groups)
        if message is not None:
            entry['message'] = message
        updates.append(entry)
    return updates


def execute(packet, binding, token, call=provider_call):
    method, body = request_body(packet, binding['groups'])
    if method == 'getMe':
        return identity(call(method, body, token), binding)
    if method == 'getUpdates':
        return incoming_updates(call(method, body, token), binding['groups'])
    identity(call('getMe', {}, token), binding)
    posted = call(method, body, token)
    chat = posted['chat']
    if chat['id'] != body['chat_id']:
        raise DriverError('Unexpected Telegram delivery destination.')
    return {'message_id': posted['message_id'], 'chat': {'id': chat['id'], 'type': chat['type']}}


def main(args, stdin, stdout, stderr):
    try:
        if len(args) != 1:
            raise DriverError('Expected a configured Telegram binding directory.')
        binding, token = load_binding(args[0])
        content = stdin.read(32769)
        if len(content) > 32768:
            raise DriverError('Telegram request exceeded the limit.')
        reply = execute(json.loads(content), binding, token)
        stdout.write(json.dumps(reply).replace(token, '[redacted]'))
        return 0
    except (DriverError, OSError, ValueError, AttributeError, KeyError, TypeError):
        stderr.write('Telegram channel driver unavailable.\n')
        return 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:], sys.stdin, sys.stdout, sys.stderr))
