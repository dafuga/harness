"""Hourly per-user disk maintenance. Default invocation only prints a plan."""
import fcntl
import os
import re
import shutil
import socket
import subprocess
import sys
import time
from collections import Counter
from pathlib import Path

GB = 10**9
ITEM = 't7w2aa8xcm'
ATTEMPTS = '.local/state/harness/tracker-native/attempts'
MAC = sys.platform == 'darwin'


def command(*args, timeout=30):
    result = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            timeout=timeout, check=True, text=True, stdin=subprocess.DEVNULL)
    return result.stdout.strip()


def old(path, cutoff):
    info = path.lstat()
    return (path.resolve() == path and info.st_uid == os.getuid()
            and info.st_mtime < cutoff and info.st_nlink == 1 and path.is_file())


def eligible(tree):
    """Require a linked checkout without hidden changes or private HEAD history."""
    def git(*args):
        return command('git', '--no-optional-locks', '-C', tree, '-c', 'core.fsmonitor=false',
                       '-c', 'core.hooksPath=/dev/null', *args)

    if not (tree / '.git').is_file() or (tree / '.git').is_symlink():
        return False
    if tree.resolve() != tree or git('rev-parse', '--show-toplevel') != str(tree):
        return False
    if git('status', '--porcelain', '--ignored', '-uall', '--ignore-submodules=none'):
        return False
    if any(not line.startswith('H ') for line in git('ls-files', '-v').splitlines()):
        return False
    if git('stash', 'list') or not git('remote', 'get-url', 'origin'):
        return False
    if git('rev-list', '-1', 'HEAD', '--not', '--remotes=origin'):
        return False
    return all(
        not git('rev-list', '-1', sha, '--not', '--remotes=origin')
        for sha in set(git('reflog', 'show', '--format=%H', 'HEAD').splitlines()))


def attempts(home, cutoff):
    for directory in (home / ATTEMPTS).glob('*'):
        if not re.fullmatch('[a-f0-9]{64}', directory.name):
            continue
        marker = directory / 'exit'
        if not marker.exists() or not old(marker, cutoff) or marker.read_bytes().strip() != b'0':
            continue
        tree = directory / 'worktree'
        if tree.exists() and tree.stat().st_mtime < cutoff and eligible(tree):
            yield 'worktree', tree
        tail = directory / 'pane-tail'
        if tail.exists() and old(tail, cutoff):
            yield 'closed-log', tail


def caches(home):
    digest = r'(?:[a-f0-9]{2}/){2}[a-f0-9]{124}'
    yield 'npm', home / '.npm/_cacache/content-v2/sha512', digest
    yield 'tmp', home / '.npm/_cacache/tmp', r'[a-f0-9]{8,32}'
    for base in ['.cache/pip', 'Library/Caches/pip']:
        yield 'pip', home / base / 'http-v2', r'(?:[a-f0-9]/){5}[a-f0-9]{56}(?:\.body)?'
    derived = home / 'Library/Developer/Xcode/DerivedData'
    yield 'build', derived, r'[^/]+/Build/Intermediates.noindex/.+\.(?:o|pcm|swiftmodule|d)'
    yield 'build', derived, r'ModuleCache.noindex/[^/]+/[^/]+\.pcm'
    if MAC and home == Path.home().resolve():
        if 'Google Chrome' in command('ps', '-axo', 'comm='):
            return
        base = Path(command('getconf', 'DARWIN_USER_TEMP_DIR')).resolve().parent / 'X'
        for app in ['com.google.Chrome', 'com.google.chrome.for.testing']:
            yield 'chrome', base / (app + '.code_sign_clone'), (
                r'code_sign_clone\.\w+/Google Chrome(?: for Testing)?\.app\.bundle/Contents/'
                r'(?:MacOS/Google Chrome(?: for Testing)?|Frameworks/.*(?:\.pak|\.dylib| Framework))')


def files(home, cutoff):
    for kind, base, pattern in caches(home):
        if base.resolve() != base or not base.is_dir():
            continue
        for root, dirs, names in os.walk(base):
            if '.git' in names or '.git' in dirs:
                dirs.clear()
                continue
            for name in names:
                path = Path(root) / name
                if re.fullmatch(pattern, str(path.relative_to(base))) and old(path, cutoff):
                    yield kind, path


def largest(home):
    sizes = []
    for name in [ATTEMPTS, '.local/state/tracker', '.npm', '.bun', '.cache', '.codex',
                 'Library/Developer', 'Library/Caches', 'projects', '.colima', '.local/share']:
        path = home / name
        if path.is_dir() and path.resolve() == path:
            try:
                size = int(command('du', '-skx', path, timeout=15).split()[0])
                sizes.append((size, name))
            except (ValueError, OSError, subprocess.SubprocessError):
                continue
    return ', '.join(f'{name} {kb * 1024 / GB:.1f} GB' for kb, name in sorted(sizes, reverse=True)[:5])


def clean(home, apply, counts):
    cutoff = time.time() - 7 * 86400
    for source in (files, attempts):
        try:
            for kind, path in source(home, cutoff):
                if not apply:
                    print(kind, path)
                elif kind == 'worktree':
                    if not eligible(path):
                        continue
                    command('git', '-C', path, 'worktree', 'remove', str(path), timeout=180)
                elif old(path, cutoff):
                    path.unlink()
                else:
                    continue
                counts[kind] += 1
        except (OSError, ValueError, subprocess.SubprocessError):
            counts[source.__name__ + '-error'] += 1


def run(home, apply):
    before = shutil.disk_usage(home).free
    counts = Counter()
    tracker = home / '.local/bin/tracker'
    host = socket.gethostname().split('.')[0]
    if before < 45 * GB:
        warning = f'{host} {before / GB:.2f} GB free. Largest measured: {largest(home) or "unknown"}'
        print(warning, flush=True)
        if apply:
            try:
                command(tracker, 'alert', ITEM, warning)
            except (OSError, subprocess.SubprocessError):
                counts['alert-error'] += 1
    if before < 80 * GB:
        clean(home, apply, counts)
    if MAC and before < 60 * GB:
        if apply:
            try:
                command('/usr/bin/tmutil', 'thinlocalsnapshots', '/', str(80 * GB - before),
                        '2', timeout=900)
                counts['local-thin-request'] += 1
            except (OSError, subprocess.SubprocessError):
                counts['thin-error'] += 1
        else:
            print('Would thin local snapshots on /')
    after = shutil.disk_usage(home).free
    summary = (f'Disk keeper {host} free {before / GB:.3f} -> {after / GB:.3f} GB, '
               f'net {(after - before) / GB:+.3f} GB, {dict(counts)}')
    print(summary, flush=True)
    if apply:
        command(tracker, 'note', ITEM, summary)


if __name__ == '__main__':
    with open(__file__, 'rb') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run(Path.home().resolve(), sys.argv[1:] == ['--apply'])
