"""Close the private viewer's Chrome windows and confirm only a new blank window remains."""
from runpy import run_path
from subprocess import DEVNULL, run
from time import monotonic, sleep
import os

health = run_path('/opt/browser/protected-chrome-health.py')
profile = health['PROFILE']
pid = int(os.readlink(profile / 'SingletonLock').rsplit('-', 1)[-1])


def windows():
    return health['chrome_windows'](pid)


def command(*args):
    run(args, check=True, timeout=8, stdout=DEVNULL, stderr=DEVNULL)


def wait_for(predicate):
    deadline = monotonic() + 5
    while monotonic() < deadline:
        current = windows()
        if predicate(current):
            return current
        sleep(0.1)
    raise RuntimeError('Cannot confirm private window disposal')


before = windows()
if not before:
    raise RuntimeError('Missing browser')
command('/usr/bin/google-chrome-stable', f'--user-data-dir={profile}', '--new-window', 'about:blank')
after = wait_for(lambda current: before < current)
blank = after - before
if len(blank) != 1:
    raise RuntimeError('Unexpected windows')
for window in before:
    command('wmctrl', '-ic', window)
wait_for(lambda current: current == blank)
