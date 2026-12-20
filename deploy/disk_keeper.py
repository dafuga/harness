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
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

GB = 10**9
ITEM = 't7w2aa8xcm'
ATTEMPTS = '.local/state/harness/tracker-native/attempts'
SHARED_CHECKS = '.local/state/harness/shared-checks'
HARNESS_HUB_RELEASES = 'Library/Application Support/HarnessHub/releases'
BUILD_DIR_NAMES = ('node_modules', '.svelte-kit', 'dist', 'build', '.turbo', 'coverage', '.next', 'target')
TMP_CACHE_PATTERNS = ('bun-cache', 'bun-cache-*', 'wet3we-bun-cache', 'bfbun-cache',
                      'node-compile-cache', 'pw-browsers', 'ms-playwright-*')
MEASURE_DIRS = (
    ATTEMPTS,
    SHARED_CHECKS,
    '.local/state/tracker',
    '.local/share',
    'projects',
    '.codex',
    '.gemini',
    '.colima',
    '.npm',
    '.bun',
    '.cache',
    'Library/Application Support',
    'Library/Developer',
    'Library/Caches',
    'Library/Containers',
    'Downloads',
)
MEASURE_TIMEOUT = 300
MAC = sys.platform == 'darwin'


def command(*args, timeout=30):
    result = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            timeout=timeout, check=True, text=True, stdin=subprocess.DEVNULL)
    return result.stdout.strip()


def active_ps():
    mypid = str(os.getpid())
    parts = []
    try:
        out = command('ps', '-axo', 'pid,command', timeout=15)
        parts.extend(
            line for line in out.splitlines()
            if line.strip() and line.strip().split()[0] != mypid
        )
    except (OSError, subprocess.SubprocessError):
        pass
    try:
        tmux = command('tmux', 'list-panes', '-a', '-F', '#{session_name} #{pane_current_path}', timeout=10)
        if tmux:
            parts.append(tmux)
    except (OSError, subprocess.SubprocessError):
        pass
    return '\n'.join(parts)


def old(path, cutoff):
    info = path.lstat()
    return (path.resolve() == path and info.st_uid == os.getuid()
            and info.st_mtime < cutoff and info.st_nlink == 1 and path.is_file())


def git_cmd(tree, *args, timeout=30):
    return command('git', '--no-optional-locks', '-C', str(tree), '-c', 'core.fsmonitor=false',
                   '-c', 'core.hooksPath=/dev/null', *args, timeout=timeout)


def is_locked(tree):
    try:
        git_dir = Path(git_cmd(tree, 'rev-parse', '--absolute-git-dir'))
        return (git_dir / 'locked').exists()
    except (OSError, subprocess.SubprocessError):
        return True


def eligible(tree):
    """Require an unlocked linked checkout without hidden tracked/untracked changes or private HEAD history."""
    if not (tree / '.git').is_file() or (tree / '.git').is_symlink():
        return False
    if tree.resolve() != tree or git_cmd(tree, 'rev-parse', '--show-toplevel') != str(tree):
        return False
    if is_locked(tree):
        return False
    if git_cmd(tree, 'status', '--porcelain', '-unormal', '--ignore-submodules=none'):
        return False
    if any(not line.startswith('H ') for line in git_cmd(tree, 'ls-files', '-v').splitlines()):
        return False
    if not git_cmd(tree, 'remote', 'get-url', 'origin'):
        return False
    if git_cmd(tree, 'rev-list', '-1', 'HEAD', '--not', '--remotes=origin'):
        return False
    return all(
        not git_cmd(tree, 'rev-list', '-1', sha, '--not', '--remotes=origin')
        for sha in set(git_cmd(tree, 'reflog', 'show', '--format=%H', 'HEAD').splitlines()))


def ignored_build_dirs(tree):
    """Yield gitignored rebuildable build/node_modules directories inside a worktree."""
    candidates = [tree / name for name in BUILD_DIR_NAMES]
    for sub in ('packages', 'apps'):
        subdir = tree / sub
        if subdir.is_dir() and not subdir.is_symlink():
            for pkg in subdir.iterdir():
                if pkg.is_dir() and not pkg.is_symlink():
                    for name in BUILD_DIR_NAMES:
                        candidates.append(pkg / name)
    for path in candidates:
        if not path.is_dir() or path.is_symlink():
            continue
        res = subprocess.run(
            ['git', '--no-optional-locks', '-C', str(tree), '-c', 'core.fsmonitor=false',
             '-c', 'core.hooksPath=/dev/null', 'check-ignore', '-q', str(path)],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=15, stdin=subprocess.DEVNULL)
        if res.returncode == 0:
            yield path


def attempts(home, cutoff, ps_out=''):
    cutoff_3d = time.time() - 3 * 86400
    attempts_dir = home / ATTEMPTS
    if not attempts_dir.is_dir():
        return
    for directory in attempts_dir.glob('*'):
        if not re.fullmatch('[a-f0-9]{64}', directory.name):
            continue
        if ps_out and directory.name in ps_out:
            continue
        mtimes = [directory.stat().st_mtime]
        tree = directory / 'worktree'
        for probe in (tree, directory / 'exit', directory / 'pane-tail', directory / 'brief.md'):
            if probe.exists():
                mtimes.append(probe.stat().st_mtime)
        if max(mtimes) >= cutoff_3d:
            continue
        if tree.is_dir() and (tree / '.git').exists():
            try:
                if is_locked(tree):
                    continue
                if eligible(tree):
                    yield 'worktree', tree
                else:
                    for bdir in ignored_build_dirs(tree):
                        yield 'build-dir', bdir
            except (OSError, subprocess.SubprocessError):
                pass
        tail = directory / 'pane-tail'
        if tail.exists() and old(tail, cutoff_3d):
            yield 'closed-log', tail


def safe_dirs(home, cutoff, ps_out=''):
    """Yield rebuildable /private/tmp caches and excess HarnessHub releases."""
    cutoff_3d = time.time() - 3 * 86400
    uid = os.getuid()
    tmp = Path('/private/tmp')
    if tmp.is_dir():
        seen = set()
        for pat in TMP_CACHE_PATTERNS:
            for path in tmp.glob(pat):
                if path in seen or path.is_symlink() or not path.is_dir():
                    continue
                seen.add(path)
                try:
                    st = path.lstat()
                except OSError:
                    continue
                if st.st_uid == uid and st.st_mtime < cutoff_3d and (not ps_out or path.name not in ps_out):
                    yield 'tmp-cache', path
    hh = home / HARNESS_HUB_RELEASES
    if hh.is_dir() and not hh.is_symlink():
        rels = []
        for path in hh.iterdir():
            if path.is_symlink() or not path.is_dir():
                continue
            try:
                st = path.lstat()
            except OSError:
                continue
            if st.st_uid == uid:
                rels.append((st.st_mtime, path))
        rels.sort(reverse=True)
        for mtime, path in rels[6:]:
            if mtime < cutoff and (not ps_out or path.name not in ps_out):
                yield 'hub-release', path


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


def _measure_dir(label, path, timeout):
    try:
        res = subprocess.run(['du', '-skx', str(path)], stdout=subprocess.PIPE,
                             stderr=subprocess.DEVNULL, timeout=timeout, text=True,
                             stdin=subprocess.DEVNULL)
        out = res.stdout.strip()
        if not out:
            return ('error', 0, label)
        size = int(out.split()[0])
        return ('ok', size, label)
    except subprocess.TimeoutExpired:
        return ('timeout', 0, label)
    except (ValueError, OSError, subprocess.SubprocessError):
        return ('error', 0, label)


def largest(home, timeout=MEASURE_TIMEOUT):
    targets = []
    for name in MEASURE_DIRS:
        path = home / name
        if path.is_dir() and path.resolve() == path:
            targets.append((name, path))
    if home == Path.home().resolve():
        tmp = Path('/private/tmp')
        if tmp.is_dir() and tmp.resolve() == tmp:
            targets.append(('/private/tmp', tmp))
    sizes = []
    timed_out = []
    if targets:
        with ThreadPoolExecutor(max_workers=min(4, len(targets))) as pool:
            futures = [pool.submit(_measure_dir, label, path, timeout) for label, path in targets]
            for fut in futures:
                status, kb, label = fut.result()
                if status == 'ok':
                    sizes.append((kb, label))
                elif status == 'timeout':
                    timed_out.append(label)
    parts = [f'{name} {kb * 1024 / GB:.1f} GB' for kb, name in sorted(sizes, reverse=True)[:8]]
    summary = ', '.join(parts)
    if timed_out:
        suffix = f'timed out: {", ".join(timed_out)}'
        return f'{summary}; {suffix}' if summary else suffix
    return summary


def clean(home, apply, counts):
    cutoff = time.time() - 7 * 86400
    ps_out = active_ps()
    sources = (
        ('files', lambda: files(home, cutoff)),
        ('attempts', lambda: attempts(home, cutoff, ps_out)),
        ('safe_dirs', lambda: safe_dirs(home, cutoff, ps_out)),
    )
    for label, source in sources:
        try:
            for kind, path in source():
                if not apply:
                    print(kind, path)
                elif kind == 'worktree':
                    if not eligible(path):
                        continue
                    try:
                        command('git', '--no-optional-locks', '-C', str(path), 'worktree', 'remove',
                                '--force', str(path), timeout=180)
                    except subprocess.SubprocessError:
                        if path.is_dir() and not path.is_symlink():
                            shutil.rmtree(path, ignore_errors=True)
                elif kind in ('build-dir', 'tmp-cache', 'hub-release'):
                    if path.is_dir() and not path.is_symlink():
                        shutil.rmtree(path, ignore_errors=True)
                    else:
                        continue
                elif old(path, cutoff if kind != 'closed-log' else time.time() - 3 * 86400):
                    path.unlink()
                else:
                    continue
                counts[kind] += 1
        except (OSError, ValueError, subprocess.SubprocessError):
            counts[label + '-error'] += 1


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
    if before < 150 * GB:
        clean(home, apply, counts)
    if MAC and before < 100 * GB:
        if apply:
            try:
                command('/usr/bin/tmutil', 'thinlocalsnapshots', '/', str(150 * GB - before),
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
