"""Private requests and write-once storage for fixed Vault workflows."""

import http.client
import json
import os
import re
import stat
import sys
import urllib.request

from harness_gmail_grant import NoRedirect

MAX_RESPONSE = 512 * 1024
MAX_INPUT = 16 * 1024
FAILURES = (OSError, ValueError, TypeError, KeyError, AttributeError, http.client.HTTPException)


def require(condition):
    if not condition:
        raise ValueError('Vault runner refused the operation.')


def matches(pattern, value):
    return isinstance(value, str) and re.fullmatch(pattern, value) is not None


def bearer(value):
    require(matches(r'[A-Za-z0-9._~+/-]{1,4096}={0,2}', value))
    return {'Authorization': 'Bearer ' + value}


def request(method, url, headers, payload=None):
    require(url.startswith('https://'))
    headers = {'Accept': 'application/json', **headers}
    body = None
    if payload is not None:
        headers['Content-Type'] = 'application/json'
        body = json.dumps(payload).encode('utf-8')
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect)
    with opener.open(req, timeout=12) as response:
        require(response.geturl() == url and 200 <= response.status < 300)
        raw = response.read(MAX_RESPONSE + 1)
    require(0 < len(raw) <= MAX_RESPONSE)
    return json.loads(raw)


def private_packet():
    mode = os.fstat(sys.stdin.fileno()).st_mode
    require(stat.S_ISFIFO(mode) or stat.S_ISSOCK(mode))
    raw = sys.stdin.buffer.read(MAX_INPUT + 1)
    require(0 < len(raw) <= MAX_INPUT)
    packet = json.loads(raw)
    require(isinstance(packet, dict))
    if set(packet) == {'password', 'otp'}:
        # Broker-approved commands receive the sealed entry through child stdin.
        require(packet['otp'] is None and isinstance(packet['password'], str))
        packet = json.loads(packet['password'])
        require(isinstance(packet, dict))
    return packet


def open_store(directory):
    require(os.path.isabs(directory) and os.path.normpath(directory) == directory)
    require(os.path.realpath(directory) == directory)
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        info = os.fstat(fd)
        require(info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o700)
        return fd
    except BaseException:
        os.close(fd)
        raise


def require_new_record(directory, name):
    for candidate in (name, name + '.part'):
        try:
            os.stat(candidate, dir_fd=directory, follow_symlinks=False)
        except FileNotFoundError:
            continue
        raise ValueError('Vault destination already exists.')


def write_record(directory, name, record):
    require_new_record(directory, name)
    temporary = name + '.part'
    flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW
    fd = os.open(temporary, flags, 0o600, dir_fd=directory)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as output:
            json.dump(record, output)
            output.flush()
            os.fsync(output.fileno())
        os.link(temporary, name, src_dir_fd=directory, dst_dir_fd=directory, follow_symlinks=False)
    finally:
        os.unlink(temporary, dir_fd=directory)
