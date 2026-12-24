"""What the encrypted profile keeps, and which browser may open it."""
import io
import json
import os
import re
import shutil
import tarfile
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

LIMIT = 256 * 1024 * 1024
RECORD = 'last-browser.json'
# Only what a browser rebuilds by itself. Cache Storage is site data and lives in the Service Worker folder.
PROFILE_CACHES = {'Cache', 'Code Cache', 'GPUCache', 'DawnGraphiteCache', 'DawnWebGPUCache'}
SHARED_CACHES = {'GPUPersistentCache', 'ShaderCache', 'GrShaderCache', 'GraphiteDawnCache'}


class Refused(Exception):
    """A refusal that is safe to show. It names no site and no account."""


def require(condition):
    if not condition:
        raise ValueError('Locked')


def version(text):
    require(re.fullmatch(r'\d{1,5}(\.\d{1,5}){3}', text))
    return tuple(map(int, text.split('.')))


def running():
    browser = os.environ['PROFILE_BROWSER']
    require(browser in ('full', 'light'))
    return browser, version(os.environ['PROFILE_VERSION'])


def other_browser():
    return 'light' if running()[0] == 'full' else 'full'


def require_closed():
    """No process of either browser may be left. It could still write the profile."""
    for stat in Path('/proc').glob('[0-9]*/stat'):
        try:
            name, _, rest = stat.read_text().partition('(')[2].rpartition(')')
        except (FileNotFoundError, ProcessLookupError):
            continue
        require(not name.startswith('chrome') or rest.split()[0] in 'ZX')


def last_used(home):
    """The browser and version that saved this profile, or None for a new one."""
    record, chrome = home / RECORD, home / 'google-chrome'
    if record.exists():
        saved = json.loads(record.read_text())
        require(saved['browser'] in ('full', 'light'))
        return saved['browser'], version(saved['version'])
    if not chrome.exists():
        return None
    # Saved before this record existed. Only full Chrome ran then, and it keeps its own version file.
    return 'full', version((chrome / 'Last Version').read_text().strip())


def admit(home):
    """Check the unlocked copy before any browser starts. The encrypted original is never touched here."""
    browser, current = running()
    last = last_used(home)
    if last is None:
        return
    if last[1] > current:
        raise Refused('A newer browser saved this profile. Update this browser, then open it again. Nothing was changed.')
    if browser == 'light' and last[0] == 'full':
        clear_registrations(home)


def clear_registrations(home):
    """The light browser cannot start workers that full Chrome registered. Sites register again at the next visit."""
    for workers in (home / 'google-chrome').glob('*/Service Worker'):
        for name in ('Database', 'ScriptCache'):
            if (workers / name).exists():
                shutil.rmtree(workers / name)


def is_cache(parts):
    if parts[0] != 'google-chrome':
        return False
    return parts[1:2] and parts[1] in SHARED_CACHES or parts[2:3] and parts[2] in PROFILE_CACHES


def snapshot(home):
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode='w', dereference=False) as tar:
        for path in home.rglob('*'):
            relative = path.relative_to(home)
            if is_cache(relative.parts) or path.is_symlink() or not (path.is_dir() or path.is_file()):
                continue
            require(buffer.tell() + path.stat().st_size <= LIMIT)
            tar.add(path, arcname=str(relative), recursive=False,
                    filter=lambda item: item if item.isfile() or item.isdir() else None)
    require(buffer.tell() <= LIMIT)
    return buffer.getvalue()


def save(archive, home, key, aad):
    browser, current = running()
    (home / RECORD).write_text(json.dumps(dict(browser=browser, version='.'.join(map(str, current)))))
    nonce = os.urandom(12)
    pending = archive.with_suffix('.pending')
    with pending.open('wb') as out:
        out.write(nonce + AESGCM(key).encrypt(nonce, snapshot(home), aad))
        out.flush()
        os.fsync(out.fileno())
    pending.replace(archive)
    directory = os.open(archive.parent, os.O_RDONLY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)
