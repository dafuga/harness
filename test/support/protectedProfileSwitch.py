"""One encrypted profile, two browsers. Synthetic site, key and phone. Run as root on a disposable Linux host:

unshare -n python3 protectedProfileSwitch.py KEEPER WORKDIR FULL LIGHT NEWER_FULL NEWER_LIGHT
"""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from itertools import count
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).parent))
from protectedProfileBox import Box, Phone, UID  # noqa: E402
from protectedProfileSite import KINDS, Site  # noqa: E402


class Profile:
    """One saved profile and the phone that holds its key."""
    visits = count()

    def __init__(self, bench, name):
        self.bench, self.name = bench, name
        self.phone = Phone()
        self.store = bench['work'] / name
        shutil.rmtree(self.store, ignore_errors=True)
        self.store.mkdir(mode=0o700)
        os.chown(self.store, UID, UID)

    def box(self, browser, act, **options):
        self.last = f'{self.name}-{next(self.visits)}'
        url = self.bench['site'].url(self.last, act)
        return Box(self.bench['keeper'], self.store, self.bench[browser], url, self.phone, **options)

    def pair(self, first, second, **options):
        """A session that signs in with one browser and can hand over to the other."""
        self.next = f'{self.name}-{next(self.visits)}'
        then = (self.bench[second], self.bench['site'].url(self.next, 'change'))
        box = self.box(first, 'login', then=then, **options)
        assert box.open() and 'done' in self.bench['site'].wait(self.last)
        return box

    def run(self, browser, act):
        """Open, act, close and save. What the page saw on arrival, or why there is nothing to see."""
        box = self.box(browser, act)
        if not box.open():
            box.kill()
            return dict(opened=False, note=box.process.stderr.read()[-200:].strip())
        seen = self.bench['site'].wait(self.last)
        return dict(opened=True, saved=box.stop(), before=seen.get('before'), after=seen.get('after'),
                    done='done' in seen, note=seen.get('failed'))

    def digest(self):
        return sha256((self.store / 'profile.enc').read_bytes()).hexdigest()


def marks(result, mark):
    before = result.get('before')
    return {kind: before[mark][kind] for kind in KINDS} if before else result


def expect(label, actual, wanted):
    assert actual == wanted, f'{label}: {actual}'
    return {label: 'ok'}


def state(*lost):
    """Everything is kept except session cookies, which end with every browser session, and what is named here."""
    return {kind: kind not in ('session cookie', *lost) for kind in KINDS}


NOTHING = dict.fromkeys(KINDS, False)


def switch(bench, name, first, second):
    p = Profile(bench, name)
    steps = [(first, 'login'), (second, 'change'), (first, 'read'), (second, 'read'), (second, 'logout'), (first, 'read')]
    runs = [p.run(*step) for step in steps]
    for step, result in zip(steps, runs):
        assert result.get('saved') and result.get('done'), f'{step}: {result}'

    def seen(browser):
        # Only full Chrome's registrations are cleared, and only on the way into the light browser.
        return state('service worker') if 'light' in browser else state()
    # By step 3 the light browser has cleared them once, and this site registers again only when it is changed.
    return {**expect(f'1. login from {first} seen in {second}', marks(runs[1], 'login'), seen(second)),
            **expect(f'2a. login still in {first}', marks(runs[2], 'login'), seen(first)),
            **expect(f'2b. change from {second} seen in {first}', marks(runs[2], 'change'), seen(first)),
            **expect(f'3a. login back in {second}', marks(runs[3], 'login'), state('service worker')),
            **expect(f'3b. change back in {second}', marks(runs[3], 'change'), state('service worker')),
            **expect(f'4. sign-out in {second} seen in {first}', marks(runs[5], 'login'), NOTHING)}


def same(bench, browser):
    p = Profile(bench, 'same-' + browser)
    first = p.run(browser, 'login')
    assert first['done'] and first['saved'], f'The rig is broken: {first}'
    return expect(f'control: {browser} to {browser}', marks(p.run(browser, 'read'), 'login'), state())


def exclusive(bench, first, second):
    p = Profile(bench, 'exclusive-' + first)
    holder = p.box(first, 'login')
    assert holder.open() and 'done' in bench['site'].wait(p.last)
    rival = p.box(second, 'read')
    opened = rival.open()
    rival.kill()
    return {**expect(f'5. {second} opened while {first} held it', opened, False),
            **expect(f'5. {first} still saved', holder.stop(), True),
            **expect(f'5. {second} opens after release', marks(p.run(second, 'read'), 'login')['cookie'], True)}


def crash(bench, first, second, during_save):
    label = 'during the save' if during_save else 'before the save'
    p = Profile(bench, f'crash-{first}-{during_save}')
    p.run(first, 'login')
    good = p.digest()
    box = p.box(second, 'change', stall=during_save)
    assert box.open() and 'done' in bench['site'].wait(p.last)
    if during_save:
        assert box.stop_until_pending(p.store)
    box.kill()
    kept, after = p.digest() == good, p.run(first, 'read')
    return {**expect(f'6. {second} killed {label}: last good save unchanged', kept, True),
            **expect(f'6. then {first} still has the login', marks(after, 'login'), state()),
            **expect(f'6. then {first} has the unsaved change', marks(after, 'change')['cookie'], False)}


def refused(bench, writer, reader):
    p = Profile(bench, f'refused-{writer}-{reader}')
    p.run(writer, 'login')
    good, result = p.digest(), p.run(reader, 'read')
    return {**expect(f'7. {reader} opens a profile from {writer}', result['opened'], False),
            **expect(f'7. {reader} says why', 'A newer browser saved this profile.' in result['note'], True),
            **expect('7. saved profile unchanged', p.digest() == good, True),
            **expect(f'7. {writer} still opens it', marks(p.run(writer, 'read'), 'login'), state())}


def newer(bench, writer, reader):
    p = Profile(bench, f'newer-{writer}-{reader}')
    p.run(writer, 'login')
    seen = p.run(reader, 'read')
    return expect(f'8. {reader} opens a profile from {writer}', marks(seen, 'login'), state('service worker'))


def one_approval(bench, first, second):
    p = Profile(bench, 'one-approval-' + first)
    box = p.pair(first, second)
    switched, seen = box.switch(), bench['site'].wait(p.next)
    kept = state('service worker') if second == 'light' else state()
    result = {**expect(f'9. {second} opens without the phone', switched, True),
              **expect(f'9. login from {first} seen in {second}', marks(seen, 'login'), kept),
              **expect('9. saved at the end', 'done' in seen and box.stop(), True)}
    after = p.run(first, 'read')
    return {**result, **expect(f'9. then {first} has both', [marks(after, 'login')['cookie'],
                                                             marks(after, 'change')['cookie']], [True, True])}


def refused_switch(bench, label, command, **options):
    p = Profile(bench, 'refused-switch-' + label.replace(' ', '-'))
    p.run('full', 'login')
    good = p.digest()
    box = p.pair('full', 'light', **options)
    opened = box.switch(command)
    box.kill()
    return {**expect(f'10. switch {label}', opened, False), **expect('10. saved profile unchanged', p.digest() == good, True)}


def after_switch(bench):
    p = Profile(bench, 'after-switch')
    box = p.pair('full', 'light')
    assert box.switch() and 'done' in bench['site'].wait(p.next)
    good, again = p.digest(), box.switch()
    box.kill()
    fresh = p.box('light', 'read')
    waits = fresh.waits_for_approval()
    fresh.kill()
    return {**expect('11. a second switch', again, False),
            **expect('11. the save made before the switch is kept', p.digest() == good, True),
            **expect('11. a new container waits for a new approval', waits, True),
            **expect('11. login still there', marks(p.run('full', 'read'), 'login')['cookie'], True)}


def main(keeper, work, *browsers):
    subprocess.run(['ip', 'link', 'set', 'lo', 'up'], check=True)
    routes = subprocess.run(['ip', 'route'], capture_output=True, text=True, check=True).stdout
    assert routes == '', 'Run without an outside network.'
    names = ('full', 'light', 'newer-full', 'newer-light')
    bench = dict(zip(names, browsers), keeper=keeper, work=Path(work), site=Site())
    for browser in names:
        same(bench, browser)
    cases = [(switch, 'full-first', 'full', 'light'), (switch, 'light-first', 'light', 'full'),
             (same, 'full'), (same, 'light'), (exclusive, 'full', 'light'), (exclusive, 'light', 'full'),
             (crash, 'full', 'light', False), (crash, 'full', 'light', True), (crash, 'light', 'full', True),
             (refused, 'newer-full', 'light'), (refused, 'newer-light', 'full'), (refused, 'newer-full', 'full'),
             (newer, 'full', 'newer-light'),
             (switch, 'newer-full-first', 'newer-full', 'newer-light'),
             (one_approval, 'full', 'light'), (one_approval, 'light', 'full'), (after_switch,)]
    with ThreadPoolExecutor(3) as pool:
        futures = [(case, pool.submit(case[0], bench, *case[1:])) for case in cases]
        futures += [((refused_switch, label), pool.submit(refused_switch, bench, label, command, **options))
                    for label, command, options in [('while the browser runs', 'early', {}),
                                                    ('without the new approval text', 'switch', dict(reopen='0'))]]
    results = {}
    for case, future in futures:
        error = future.exception()
        label = ' '.join([case[0].__name__, *map(str, case[1:])])
        results[label] = {'error': repr(error)} if error else future.result()
    print(json.dumps(results, indent=1))
    sys.exit(any('error' in result for result in results.values()))


if __name__ == '__main__':
    main(*sys.argv[1:])
