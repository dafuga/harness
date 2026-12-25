"""Executor-only website session check for the open browser, full or light."""

from contextlib import contextmanager
import fcntl
import json
import os
from pathlib import Path
import re
import socket
from subprocess import DEVNULL, PIPE, CalledProcessError, SubprocessError, run
import sys
from time import monotonic, sleep

import gi

gi.require_version('Atspi', '2.0')
from gi.repository import Atspi, GLib

sys.path.insert(0, '/opt/browser')
sys.dont_write_bytecode = True
from protected_sign_in import GOOGLE_ACCOUNT_PAGE, classify_google  # noqa: E402

PROFILE = Path('/tmp/protected/home/google-chrome')
WORK = Path('/tmp/protected')
PROBE_LOCK = Path('/tmp/harness-chrome-session/probe.lock')


def xprop(*args):
    return run(['xprop', *args], stdout=PIPE, stderr=DEVNULL, text=True, timeout=2, check=True).stdout


def listed_windows():
    return re.findall(r'\b0x[0-9a-f]+\b', xprop('-root', '_NET_CLIENT_LIST'))


def owned_by(window, pid):
    """A window can close between the list and this question. One that is still listed has to answer."""
    try:
        return xprop('-id', window, '_NET_WM_PID').strip().endswith(f'= {pid}')
    except CalledProcessError:
        for _ in range(10):
            if window not in listed_windows():
                return False
            sleep(0.05)
        raise


def chrome_windows(pid):
    return {window for window in listed_windows() if owned_by(window, pid)}


def children(node):
    return [node.get_child_at_index(index) for index in range(node.get_child_count())]


def browser_snapshot(atspi, pid):
    deadline = monotonic() + 4
    while monotonic() < deadline:
        for app in children(atspi.get_desktop(0)):
            if app is not None and app.get_process_id() == pid:
                frames = children(app)
                if frames and None not in frames:
                    return app, set(frames)
        sleep(0.15)
    return None


def document_location(atspi, frame):
    for relation in frame.get_relation_set():
        if relation.get_relation_type() == atspi.RelationType.EMBEDS:
            tab = relation.get_target(0)
            document = tab.get_document_iface()
            if document:
                return document.get_document_attribute_value('URI')
    return None


def wait_for_status(atspi, snapshot, classify, deadline):
    app, previous = snapshot
    while monotonic() < deadline:
        new_frames = set(children(app)) - previous
        if len(new_frames) > 1:
            break
        if new_frames:
            try:
                location = document_location(atspi, next(iter(new_frames)))
            except (AttributeError, GLib.Error):
                # A navigation can replace its accessibility document during this read.
                location = None
            status = classify(location) if location else 'unknown'
            if status != 'unknown':
                return status
        sleep(0.15)
    return 'unknown'


@contextmanager
def probe_window(pid, url):
    previous = chrome_windows(pid)
    if not previous:
        raise RuntimeError('No persistent Chrome window')
    try:
        run(
            ['/usr/bin/google-chrome-stable', f'--user-data-dir={PROFILE}', '--new-window', url],
            stdout=DEVNULL, stderr=DEVNULL, timeout=8, check=True
        )
        yield
    finally:
        opened = chrome_windows(pid) - previous
        if len(opened) != 1:
            raise RuntimeError('Could not isolate the probe window')
        run(['wmctrl', '-ic', next(iter(opened))], stdout=DEVNULL, stderr=DEVNULL, timeout=2, check=True)
        deadline = monotonic() + 3
        while chrome_windows(pid) - previous:
            if monotonic() >= deadline:
                raise RuntimeError('Could not close the probe window')
            sleep(0.15)


def probe(url, classify, timeout=12):
    """Run with viewer input and other browser work excluded by the executor."""
    try:
        with PROBE_LOCK.open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            pid = int(os.readlink(PROFILE / 'SingletonLock').rsplit('-', 1)[-1])
            Atspi.set_timeout(1000, 1000)
            snapshot = browser_snapshot(Atspi, pid)
            if snapshot is None:
                return 'unknown'
            with probe_window(pid, url):
                return wait_for_status(Atspi, snapshot, classify, monotonic() + timeout)
    except (AttributeError, GLib.Error, OSError, RuntimeError, SubprocessError, ValueError):
        # D-Bus, window manager and navigation failures reveal neither URLs nor page contents.
        return 'unknown'


def ask_light():
    """The light browser has no window to read. Its driver looks at the same page and gives the same three answers."""
    try:
        with socket.socket(socket.AF_UNIX) as pipe:
            pipe.settimeout(30)
            pipe.connect(str(WORK / 'view.sock'))
            pipe.sendall(b'{"ask":"sign_in"}\n')
            status = json.loads(pipe.makefile().readline(4096)).get('ok')
        return status if status in ('ready', 'reauth-required') else 'unknown'
    except (AttributeError, OSError, ValueError):
        return 'unknown'


def check():
    try:
        kind = (WORK / 'open').read_text()
    except OSError:
        return 'unknown'
    return ask_light() if kind == 'light' else probe(GOOGLE_ACCOUNT_PAGE, classify_google)


if __name__ == '__main__':
    print(check())
