"""Private stdin sink for the BuildFlexity QA GitHub Issues credential."""

import http.client
import json
import os
import re
import subprocess
import sys

from secret_pipe import wipe, write_secret


GCLOUD = '/opt/homebrew/bin/gcloud'
PROJECT = 'buildflexity-app'
SECRET = 'buildflexity-slack-qa-github-issues-token'
OWNER = 'dafuga'
REPOSITORY = 'buildflexity'
MAX_TOKEN_BYTES = 128
TIMEOUT = 15


def store_token(credential):
    command = (
        GCLOUD, 'secrets', 'versions', 'add', SECRET, '--data-file=-',
        f'--project={PROJECT}', '--quiet', '--format=none', '--verbosity=none',
        '--no-log-http',
    )
    environment = {
        'HOME': os.path.expanduser('~'),
        'PATH': '/opt/homebrew/bin:/usr/bin:/bin',
        'CLOUDSDK_API_ENDPOINT_OVERRIDES_SECRETMANAGER': 'https://secretmanager.googleapis.com/',
        'CLOUDSDK_CORE_DISABLE_FILE_LOGGING': 'true',
        'CLOUDSDK_CORE_LOG_HTTP': 'false',
    }
    write_secret(command, credential, TIMEOUT, env=environment)


def github_status(credential):
    connection = http.client.HTTPSConnection('api.github.com', timeout=TIMEOUT)
    headers = {
        'Authorization': 'Bearer ' + credential.decode('ascii'),
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'Harness-Vault',
    }
    try:
        connection.request('GET', '/user', headers=headers)
        with connection.getresponse() as response:
            if response.status != 200:
                return response.status
            body = response.read(32_769)
            if len(body) > 32_768 or json.loads(body).get('login') != OWNER:
                return None
        connection.request(
            'GET', f'/repos/{OWNER}/{REPOSITORY}/issues?per_page=1', headers=headers,
        )
        with connection.getresponse() as response:
            return response.status
    finally:
        connection.close()


def deliver(receive, emit):
    credential = bytearray(MAX_TOKEN_BYTES + 1)
    try:
        read_token(receive, credential)
        if not re.fullmatch(rb'github_pat_[a-zA-Z0-9_]{40,117}', credential):
            raise ValueError()
        status = verify_status(credential)
        if status != 200:
            emit(f'GitHub API HTTP {status}' if status else 'GitHub API status unavailable')
            return 2
        store_token(credential)
    except (OSError, ValueError, subprocess.SubprocessError):
        emit('storage unconfirmed; check provider and Secret Manager state before retrying')
        return 1
    else:
        emit('stored; GitHub API HTTP 200')
        return 0
    finally:
        wipe(credential)


def read_token(receive, credential):
    length = 0
    while length < len(credential):
        with memoryview(credential)[length:] as rest:
            size = receive.readinto(rest)
        if size is None:
            break
        if size == 0:
            del credential[length:]
            return
        length += size
    raise ValueError()


def verify_status(credential):
    try:
        return github_status(credential)
    except (OSError, ValueError, AttributeError, http.client.HTTPException):
        return None


if __name__ == '__main__':
    if len(sys.argv) != 2 or sys.argv[1] != '--from-reviewed-pipe' or sys.stdin.isatty():
        sys.exit('Requires --from-reviewed-pipe and a private producer on stdin.')
    sys.exit(deliver(sys.stdin.buffer, print))
