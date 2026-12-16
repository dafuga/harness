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
        (self.home / '.npm/_cacache/tmp/abcdef12').symlink_to(safe[-1])
        (self.home / '.cache').symlink_to(self.home / 'outside')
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
        self.assertTrue(keeper.eligible(self.tree))
        for name in ['ignored', 'untracked']:
            extra = self.plant(self.tree / name)
            self.assertFalse(keeper.eligible(self.tree))
            extra.unlink()
        git('-c', 'user.email=test@example.org', '-c', 'user.name=test', 'commit',
            '--allow-empty', '-m', 'private', cwd=self.tree)
        self.assertFalse(keeper.eligible(self.tree))
        git('reset', '--soft', 'HEAD^', cwd=self.tree)
        self.assertFalse(keeper.eligible(self.tree))
        git('update-ref', 'refs/remotes/origin/main', 'HEAD@{1}', cwd=self.tree)
        os.utime(self.tree, (1, 1))
        keeper.clean(self.home, True, keeper.Counter())
        self.assertTrue(self.tree.exists())
        self.plant(self.attempt / 'exit')
        keeper.clean(self.home, True, keeper.Counter())
        self.assertFalse(self.tree.exists())

    def test_chrome_and_packages(self):
        clone = self.plant('X/com.google.Chrome.code_sign_clone/code_sign_clone.a1/'
                           'Google Chrome.app.bundle/Contents/MacOS/Google Chrome')
        package = self.plant('.npm/_cacache/content-v2/sha512/01/23/' + 'a' * 124)
        fresh = self.plant('.npm/_cacache/tmp/87654321')
        fresh.touch()
        with patch.object(keeper, 'MAC', True), patch.object(Path, 'home', return_value=self.home), \
                patch.object(keeper, 'command', side_effect=['Google Chrome', '', str(self.home / 'T')]):
            keeper.clean(self.home, True, keeper.Counter())
            self.assertTrue(clone.exists())
            self.assertFalse(package.exists())
            keeper.clean(self.home, True, keeper.Counter())
            self.assertFalse(clone.exists())
            self.assertTrue(fresh.exists())

    def test_levels(self):
        for gb, mac in [(80, True), (60, True), (45, True), (44, True), (20, False)]:
            with patch.object(keeper, 'MAC', mac), patch.object(keeper, 'command') as call, \
                    patch.object(keeper, 'clean') as clean, patch.object(keeper.shutil, 'disk_usage',
                    return_value=SimpleNamespace(free=gb * keeper.GB)):
                keeper.run(self.home, True)
                self.assertEqual(clean.called, gb < 80)
                actions = [x.args[1] for x in call.call_args_list]
                self.assertEqual('alert' in actions, gb < 45)
                self.assertEqual('thinlocalsnapshots' in actions, mac and gb < 60)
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
