import os
import plistlib
import subprocess
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import disk_keeper as keeper
import install_disk_keeper as installer


class Keeper(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name).resolve()
        self.attempt = self.home / keeper.ATTEMPTS / ('a' * 64)
        self.tree = self.attempt / 'worktree'

    def plant(self, name):
        path = self.home / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text('0')
        os.utime(path, (1, 1))
        return path

    def test_siblings(self):
        trash = [self.plant('.npm/_cacache/tmp/12345678'), self.plant(self.attempt / 'pane-tail'),
                 self.plant('Library/Developer/Xcode/DerivedData/x/Build/Intermediates.noindex/x.o')]
        safe = [self.plant(x) for x in ['Documents/x.o', '.ssh/id_ed25519', 'backups/x',
                                        'vm.qcow2', '.npm/_cacache/tmp/m.safetensors',
                                        self.attempt / 'exit', 'outside/abcdef12']]
        os.utime(self.attempt, (1, 1))
        (self.home / '.npm/_cacache/tmp/abcdef12').symlink_to(safe[-1])
        (self.home / '.cache').symlink_to(self.home / 'outside')
        with patch.object(keeper, 'active_ps', return_value=''):
            keeper.clean(self.home, False, keeper.Counter())
            self.assertTrue(all(x.exists() for x in trash))
            keeper.clean(self.home, True, keeper.Counter())
        self.assertFalse(any(x.exists() for x in trash))
        self.assertTrue(all(x.read_text() == '0' for x in safe))

    def test_worktree(self):
        def git(*args, cwd=self.home):
            subprocess.run(['git', *args], cwd=cwd, check=True, capture_output=True)

        git('init')
        self.plant('.gitignore').write_text('ignored\n')
        git('add', '.gitignore')
        git('-c', 'user.email=test@example.org', '-c', 'user.name=test', 'commit', '-m', 'base')
        git('remote', 'add', 'origin', str(self.home))
        git('update-ref', 'refs/remotes/origin/main', 'HEAD')
        git('worktree', 'add', '--detach', str(self.tree))
        # A stash in the main repo must not block cleaning a clean linked worktree
        (self.home / '.gitignore').write_text('ignored\n# stash\n')
        git('-c', 'user.email=test@example.org', '-c', 'user.name=test', 'stash', 'push', '-m', 'main-stash')
        self.assertTrue(keeper.eligible(self.tree))
        # A locked worktree must never be eligible for cleanup
        git('worktree', 'lock', str(self.tree))
        self.assertFalse(keeper.eligible(self.tree))
        git('worktree', 'unlock', str(self.tree))
        self.assertTrue(keeper.eligible(self.tree))
        # Gitignored files do not make a linked worktree ineligible, untracked files do
        ignored = self.plant(self.tree / 'ignored')
        self.assertTrue(keeper.eligible(self.tree))
        ignored.unlink()
        untracked = self.plant(self.tree / 'untracked')
        self.assertFalse(keeper.eligible(self.tree))
        untracked.unlink()
        git('-c', 'user.email=test@example.org', '-c', 'user.name=test', 'commit',
            '--allow-empty', '-m', 'private', cwd=self.tree)
        self.assertFalse(keeper.eligible(self.tree))
        git('reset', '--soft', 'HEAD^', cwd=self.tree)
        self.assertFalse(keeper.eligible(self.tree))
        git('update-ref', 'refs/remotes/origin/main', 'HEAD@{1}', cwd=self.tree)
        self.plant(self.attempt / 'exit')
        os.utime(self.tree, (1, 1))
        os.utime(self.attempt, (1, 1))
        # Active process referencing the attempt protects it from cleanup
        with patch.object(keeper, 'active_ps', return_value=f'12345 agy {self.attempt.name}'):
            keeper.clean(self.home, True, keeper.Counter())
        self.assertTrue(self.tree.exists())
        # Once inactive and older than 3 days, it is cleaned
        with patch.object(keeper, 'active_ps', return_value=''):
            keeper.clean(self.home, True, keeper.Counter())
        self.assertFalse(self.tree.exists())

    def test_largest_reports_real_sizes_and_timeouts(self):
        for rel in ('projects', keeper.ATTEMPTS, '.codex', '.local/state/tracker', 'Library/Application Support'):
            (self.home / rel).mkdir(parents=True, exist_ok=True)

        fake_kb = {
            str(self.home / 'projects'): (0, '740000000\tprojects\n'),
            str(self.home / keeper.ATTEMPTS): (0, '427000000\tattempts\n'),
            str(self.home / '.codex'): (0, '80000000\t.codex\n'),
            # Non-zero exit from a single TCC-protected subdir still produces valid stdout
            str(self.home / 'Library/Application Support'): (1, '79000000\tLibrary/Application Support\n'),
        }

        def fake_run(args, **kwargs):
            target = str(args[2])
            if target == str(self.home / '.local/state/tracker'):
                raise subprocess.TimeoutExpired(args, kwargs.get('timeout', 30))
            rc, out = fake_kb[target]
            return SimpleNamespace(returncode=rc, stdout=out)

        with patch.object(keeper.subprocess, 'run', side_effect=fake_run):
            report = keeper.largest(self.home, timeout=120)
        self.assertIn('projects 757.8 GB', report)
        self.assertIn(f'{keeper.ATTEMPTS} 437.2 GB', report)
        self.assertIn('Library/Application Support 80.9 GB', report)
        self.assertLess(report.index('projects'), report.index(keeper.ATTEMPTS))
        self.assertLess(report.index(keeper.ATTEMPTS), report.index('.codex'))
        self.assertIn('timed out: .local/state/tracker', report)

    def test_chrome_and_packages(self):
        clone = self.plant('X/com.google.Chrome.code_sign_clone/code_sign_clone.a1/'
                           'Google Chrome.app.bundle/Contents/MacOS/Google Chrome')
        package = self.plant('.npm/_cacache/content-v2/sha512/01/23/' + 'a' * 124)
        fresh = self.plant('.npm/_cacache/tmp/87654321')
        fresh.touch()
        with patch.object(keeper, 'MAC', True), patch.object(Path, 'home', return_value=self.home), \
                patch.object(keeper, 'active_ps', return_value=''), \
                patch.object(keeper, 'command', side_effect=['Google Chrome', '', str(self.home / 'T')]):
            keeper.clean(self.home, True, keeper.Counter())
            self.assertTrue(clone.exists())
            self.assertFalse(package.exists())
            keeper.clean(self.home, True, keeper.Counter())
            self.assertFalse(clone.exists())
            self.assertTrue(fresh.exists())

    def test_levels(self):
        for gb, mac in [(150, True), (149, True), (100, True), (99, True), (45, True), (44, True), (20, False)]:
            with patch.object(keeper, 'MAC', mac), patch.object(keeper, 'command') as call, \
                    patch.object(keeper, 'clean') as clean, patch.object(keeper.shutil, 'disk_usage',
                    return_value=SimpleNamespace(free=gb * keeper.GB)):
                keeper.run(self.home, True)
                self.assertEqual(clean.called, gb < 150)
                actions = [x.args[1] for x in call.call_args_list]
                self.assertEqual('alert' in actions, gb < 45)
                self.assertEqual('thinlocalsnapshots' in actions, mac and gb < 100)
                self.assertEqual(actions[-1], 'note')

    def test_install(self):
        for mac in [True, False]:
            plans = list(installer.definitions(self.home, mac))
            sibling = self.plant(plans[0][0].parent / 'other')
            with patch.object(subprocess, 'run'):
                installer.install(self.home, mac, False)
                self.assertFalse(plans[0][0].exists())
                installer.install(self.home, mac, True)
                self.assertTrue(sibling.exists())
                if mac:
                    self.assertEqual(plistlib.loads(plans[0][0].read_bytes())['StartInterval'], 3600)
                else:
                    self.assertIn('OnCalendar=hourly', plans[-1][0].read_text())
                with self.assertRaises(FileExistsError):
                    installer.install(self.home, mac, True)


if __name__ == '__main__':
    unittest.main()
