"""Synthetic checks for the protected Chrome executor's Tracker notification."""

from pathlib import Path
from runpy import run_path
from subprocess import CalledProcessError
import sys
from tempfile import TemporaryDirectory


def verify_reporting(record):
    sent = []

    def alert():
        sent.append('alert')

    def unavailable():
        raise CalledProcessError(1, ['tracker', 'alert'])

    with TemporaryDirectory() as temp:
        state = Path(temp)
        record(state, 'reauth-required', alert)
        record(state, 'ready', alert)
        record(state, 'unknown', alert)
        assert sent == []
        try:
            record(state, 'reauth-required', unavailable)
        except CalledProcessError:
            assert (state / 'google-session-state').read_text() == 'ready\n'
        else:
            raise AssertionError('A delivery failure must remain retryable.')
        record(state, 'reauth-required', alert)
        record(state, 'reauth-required', alert)
        assert sent == ['alert']
        record(state, 'ready', alert)
        record(state, 'reauth-required', alert)
        assert sent == ['alert', 'alert']


def verify_relay(relay):
    home = Path('/fixture')
    socket = home / 'docker.sock'
    relay.__globals__['output'] = lambda _: b'volume unrelated'
    try:
        relay(home, socket)
    except RuntimeError:
        pass
    else:
        raise AssertionError('Unexpected profile volume admitted')
    relay.__globals__['output'] = lambda _: b'volume harness-browser-google-slack-profile'
    command = relay(home, socket)
    assert command[-7:] == ['exec', '-i', 'harness-browser-google-slack', 'socat', '-T8',
                           'STDIO', 'UNIX-CONNECT:/tmp/protected/phone.sock']


executor = run_path(sys.argv[1])
verify_reporting(executor['record_health'])
verify_relay(executor['phone_relay'])
print('Tracker alert routing, suppression, delivery retry and rearming passed.')
