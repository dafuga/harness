"""What the encrypted profile keeps, and which browser may open it."""
import io
import json
import os
import re
import shutil
import tarfile
from pathlib import Path
from urllib.parse import unquote, urlsplit

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

LIMIT = 256 * 1024 * 1024
RECORD = 'last-browser.json'
# In memory next to the opened profile: the page a browser had open when it closed, for the one that opens next.
LAST_PAGE = 'last-page'
# Words in the address of a page that signs someone in or acts on a one-time link. Too many matches do no harm.
ONE_TIME = re.compile(
    r'log[-_.]?[io]n|sign[-_.]?(in|on|up|out)|log[-_.]?out|auth(?!or(?!i))|passw|passcode|verif|confirm|recover|reset'
    r'|token|invit|activat|magic|saml|openid|oidc|callback|consent|(?<![a-z])(sso|otp|2fa|mfa|session)(?![a-z])')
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


def kept_page(url):
    """What may be saved of an address, or None. Https only, and never a query, a fragment or a name before the host."""
    if not isinstance(url, str) or not re.fullmatch(r'https://[!-~]{1,8000}', url):
        return None
    try:
        parts = urlsplit(url)
        host = parts.netloc.rpartition('@')[2]
        if not parts.hostname or not re.fullmatch(r'[A-Za-z0-9.\-]+(:\d{1,5})?|\[[0-9a-fA-F:.]+\](:\d{1,5})?', host):
            return None
    except ValueError:
        return None
    # Some sites put a session after a semicolon in the path.
    path = re.sub(r';[^/]*', '', parts.path)
    if parts.hostname.startswith(('account.', 'accounts.', 'id.')) or ONE_TIME.search(unquote(host + path).lower()):
        path = '/'
    return f'https://{host}{path or "/"}'


def hand_over_page(home):
    """After the phone approved: leave the saved address where the start script looks for the page to open."""
    record = home / RECORD
    page = kept_page(json.loads(record.read_text()).get('page')) if record.exists() else None
    if page:
        (home.parent / LAST_PAGE).write_text(page)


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
    record, left = dict(browser=browser, version='.'.join(map(str, current))), home.parent / LAST_PAGE
    page = kept_page(left.read_text()) if left.exists() else None
    # Written anew each time, so without a page the one from before is gone too.
    (home / RECORD).write_text(json.dumps(dict(record, page=page) if page else record))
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
