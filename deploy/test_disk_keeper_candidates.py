"""Exercise cleanup selection in temporary directories with no host service access."""
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import disk_keeper as keeper


class CandidateTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name).resolve()
        self.tmp = self.home / 'tmp'
        self.tmp.mkdir()
        redirect = patch.object(keeper, 'Path', self.local_path)
        redirect.start()
        self.addCleanup(redirect.stop)

    def local_path(self, path):
        return self.tmp if path == '/private/tmp' else Path(path)

    def directory(self, path, mtime=1):
        path.mkdir(parents=True)
        os.utime(path, (mtime, mtime))
        return path

    def test_cache_patterns_overlap_and_active_or_linked_directories_survive(self):
        candidate = self.directory(self.tmp / 'bun-cache-old')
        active = self.directory(self.tmp / 'bun-cache-active')
        sibling = self.directory(self.home / 'sibling')
        link = self.tmp / 'bun-cache-link'
        link.symlink_to(sibling)
        patterns = ('bun-cache-*', 'bun-cache-old')
        with patch.object(keeper, 'TMP_CACHE_PATTERNS', patterns):
            found = list(keeper.safe_dirs(self.home, 100, str(active)))
        self.assertEqual(found, [('tmp-cache', candidate)])

    def test_keeps_six_newest_releases_and_skips_active_older_one(self):
        root = self.home / keeper.HARNESS_HUB_RELEASES
        releases = [self.directory(root / f'release-{i}', i) for i in range(1, 9)]
        found = list(keeper.safe_dirs(self.home, 100, str(releases[1])))
        self.assertEqual(found, [('hub-release', releases[0])])

    def test_locked_worktree_protects_its_log(self):
        attempt = self.home / keeper.ATTEMPTS / ('b' * 64)
        tree = attempt / 'worktree'
        self.directory(tree / '.git')
        log = attempt / 'pane-tail'
        log.write_text('keep')
        for path in (attempt, tree, log):
            os.utime(path, (1, 1))
        with patch.object(keeper, 'is_locked', return_value=True) as locked:
            self.assertEqual(list(keeper.attempts(self.home, 100)), [])
        locked.assert_called_once_with(tree)

    def test_source_error_retains_partial_counts_and_allows_next_source(self):
        def interrupted(*_):
            yield 'tmp', self.home / 'first'
            raise OSError('read failed')

        counts = keeper.Counter()
        log = ('closed-log', self.home / 'last')
        with (
            patch.object(keeper, 'active_ps', return_value=''),
            patch.object(keeper, 'files', interrupted),
            patch.object(keeper, 'attempts', return_value=[log]),
        ):
            keeper.clean(self.home, False, counts)
        self.assertEqual(counts, {'tmp': 1, 'files-error': 1, 'closed-log': 1})


if __name__ == '__main__':
    unittest.main()
