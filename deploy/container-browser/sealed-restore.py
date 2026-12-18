"""Receive one keeper archive onto an empty, stopped Linux browser volume."""
import fcntl
from hashlib import sha256
import os
from pathlib import Path
import re
import sys
from tempfile import NamedTemporaryFile

# The keeper encrypts a padded tar with a 12-byte nonce and a 16-byte tag.
LIMIT = 256 * 1024 * 1024
OVERHEAD = 28


def require(condition):
    if not condition:
        raise ValueError('Recovery refused')


def restore(store, source, expected):
    require(re.fullmatch('[0-9a-f]{64}', expected))
    directory = os.open(store, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fcntl.flock(directory, fcntl.LOCK_EX | fcntl.LOCK_NB)
        require(os.fstat(directory).st_uid == os.geteuid())
        require(not os.listdir(directory))
        receive(directory, store, source, expected)
    finally:
        os.close(directory)


def receive(directory, store, source, expected):
    digest = sha256()
    with NamedTemporaryFile(dir=store, prefix='.restore-') as pending:
        while chunk := source.read(1024 * 1024):
            require(pending.tell() + len(chunk) <= LIMIT + OVERHEAD)
            digest.update(chunk)
            pending.write(chunk)
        length = pending.tell() - OVERHEAD
        require(length >= 10240 and length % 10240 == 0)
        require(digest.hexdigest() == expected)
        pending.flush()
        os.fsync(pending.fileno())
        name = Path(pending.name).name
        require(os.listdir(directory) == [name])
        require(os.path.samestat(os.fstat(pending.fileno()), os.stat(name, dir_fd=directory, follow_symlinks=False)))
        os.link(name, 'profile.enc', src_dir_fd=directory, dst_dir_fd=directory, follow_symlinks=False)
    os.fsync(directory)


if __name__ == '__main__':
    try:
        require(len(sys.argv) == 2 and not sys.stdin.isatty())
        require(os.geteuid() == 10001 and os.path.ismount('/profile'))
        restore(Path('/profile'), sys.stdin.buffer, sys.argv[1])
    except (OSError, ValueError):
        sys.exit('Recovery refused. Inspect the destination before retrying.')
    print('Sealed archive received. Phone authentication pending.')
