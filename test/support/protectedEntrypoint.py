"""The container's own start script with both real browsers, a synthetic site and a test phone. Run as root on a disposable Linux host:

unshare -n python3 -I protectedEntrypoint.py CASE DEPLOY WORKDIR FULL LIGHT
"""
import json
import os
from hashlib import sha256
from pathlib import Path
import re
import shutil
import signal
import socket
import subprocess
import sys
import time

sys.path.insert(0, str(Path(__file__).parent))
from protectedProfileBox import UID, Box, Phone, close, isolate  # noqa: E402
from protectedProfileSite import KINDS, Site  # noqa: E402

STUBS = {
    # The test host forbids the user namespaces Chrome's sandbox needs. The product keeps its sandbox.
    'usr/bin/google-chrome-stable': 'echo $$ >/tmp/full-pid; exec {full} --no-sandbox "$@"',
    'opt/light-browser/chrome-headless-shell': 'exec {light} --no-sandbox "$@"',
    'usr/bin/Xvnc': 'exec Xvfb :99 -screen 0 600x1100x24 -nolisten tcp',
    'usr/bin/openbox': '[ "$1" = --startup ] && $2; exec sleep 600',
    'usr/bin/xprop': '[ "$1" = -root ] && echo 0x1 || echo "_NET_WM_PID(CARDINAL) = $(cat /tmp/full-pid)"',
    'usr/bin/wmctrl': 'exec python3 -I {here} --close',
}


def prepare(root, spec):
    shutil.copytree(spec['deploy'], root / 'opt/browser')
    # The image has this user. The session bus refuses one without a name.
    with (root / 'etc/passwd').open('a') as users:
        users.write(f'synthetic:x:{UID}:{UID}::/profile:/usr/sbin/nologin\n')
    for name, body in STUBS.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.unlink(missing_ok=True)
        path.write_text('#!/bin/bash\n' + body.format(here=__file__, **spec) + '\n')
        path.chmod(0o755)


def inside(spec):
    """The first process of the container: passes signals on and reaps, as docker's --init does."""
    isolate(spec, lambda root: prepare(root, spec))
    env = dict(PATH='/usr/bin:/bin', PROFILE_VERSION=spec['version'], PROFILE_REOPEN='1', PROFILE_BROWSER=spec['first'],
               DBUS_SESSION_BUS_ADDRESS='unix:path=/tmp/harness-chrome-session/bus', **spec['pins'])
    main = subprocess.Popen(['/bin/bash', '/opt/browser/protected-entrypoint.sh'], env=env)
    for number in (signal.SIGTERM, signal.SIGUSR1):
        signal.signal(number, lambda number, _: os.kill(main.pid, number))
    while True:
        pid, status = os.wait()
        if pid == main.pid:
            os._exit(os.waitstatus_to_exitcode(status) & 0xff)


class Container(Box):
    def __init__(self, bench, first, phone):
        self.phone = phone
        spec = dict(bench, first=first, pins=phone.pins)
        self.process = subprocess.Popen(['unshare', '-m', '-u', '-p', '-f', '--propagation', 'private',
                                         sys.executable, '-I', __file__, '--inside', json.dumps(spec)])

    def pid(self):
        return int(Path(f'/proc/{self.process.pid}/task/{self.process.pid}/children').read_text().split()[0])

    def file(self, name):
        return Path(f'/proc/{self.pid()}/root/tmp/protected', name)

    def wait_open(self, kind, seconds=40):
        def ready():
            try:
                return self.file('open').read_text() == kind
            except (OSError, IndexError):
                return False
        until(lambda: ready() or self.process.poll() is not None, seconds)
        assert ready(), f'{kind} did not open'

    def start(self, kind):
        self.phone.approve(self.address())
        self.wait_open(kind)
        return self

    def send(self, number):
        os.kill(self.pid(), number)

    def ask(self, **request):
        with socket.socket(socket.AF_UNIX) as pipe:
            pipe.settimeout(30)
            pipe.connect(str(self.file('view.sock')))
            pipe.sendall(json.dumps(request).encode() + b'\n')
            return json.loads(pipe.makefile().readline())['ok']

    def programs(self):
        """What runs in the container, by its command line."""
        lines = subprocess.run(['ps', '-eo', 'pidns,args'], capture_output=True, text=True).stdout.splitlines()
        own = os.readlink(f'/proc/{self.pid()}/ns/pid')[5:-1]
        return ' '.join(line for line in lines if line.split()[0] == own)

    def end(self):
        self.send(signal.SIGTERM)
        return self.process.wait(60)


def until(ready, seconds):
    deadline = time.monotonic() + seconds
    while not ready():
        assert time.monotonic() < deadline, 'It did not happen in time.'
        time.sleep(0.05)


def seen(site, box, mark='login'):
    report = site.wait(box)
    assert 'done' in report, f'{box}: {report}'
    return {kind for kind in KINDS if report['before'][mark][kind]}


def main(case, deploy, work, full, light):
    subprocess.run(['ip', 'link', 'set', 'lo', 'up'], check=True)
    store = Path(work, case)
    shutil.rmtree(store, ignore_errors=True)
    store.mkdir(mode=0o700)
    os.chown(store, UID, UID)
    version = re.search(r'[0-9.]{8,}', subprocess.run([light, '--version'], capture_output=True, text=True).stdout)[0]
    bench = dict(deploy=deploy, store=str(store), full=full, light=light, version=version)
    site, phone = Site(), Phone()
    digest = lambda: sha256((store / 'profile.enc').read_bytes()).hexdigest()  # noqa: E731
    first = 'full' if case == 'full-first' else 'light'
    box = Container(bench, first, phone).start(first)
    if case == 'full-first':
        assert '--remote-debugging' not in box.programs() and 'Xvfb' in box.programs()
        box.send(signal.SIGUSR1)
        box.wait_open('light')
        assert not re.search('Xvfb|dbus-daemon', box.programs()), 'the display is gone'
        box.ask(ask='open', url=site.url('one', 'login'))
        assert 'done' in site.wait('one')
        kept = digest()
        box.send(signal.SIGUSR1)
        assert box.process.wait(60) != 0, 'one approval covers one switch'
        assert digest() == kept, 'the save made before the switch is kept'
    else:
        box.ask(ask='open', url=site.url('one', 'login'))
        assert 'done' in site.wait('one')
        site.reports.pop('one')
        box.send(signal.SIGUSR1)
        if case == 'stop-during-switch':
            time.sleep(0.3)
        else:
            box.wait_open('full')
            assert {'cookie', 'local storage', 'IndexedDB'} <= seen(site, 'one'), 'the same page opens, signed in'
            assert '--remote-debugging' not in box.programs() and '--headless' not in box.programs()
        assert box.end() == 0, 'closed and saved'
        again = Container(bench, 'light', phone).start('light')
        again.ask(ask='open', url=site.url('two', 'read'))
        assert {'cookie', 'local storage', 'IndexedDB'} <= seen(site, 'two')
        assert again.end() == 0
    print(case, 'ok', flush=True)


if __name__ == '__main__':
    if sys.argv[1] == '--inside':
        inside(json.loads(sys.argv[2]))
    elif sys.argv[1] == '--close':
        close(None, os.environ['DISPLAY'], False)
    else:
        main(*sys.argv[1:])
