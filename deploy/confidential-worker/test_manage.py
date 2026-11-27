import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from manage import Domain, execute

CHECK = Path(__file__).resolve().with_name("check.sh")


class LeaseTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.directory = Path(directory.name)
        self.domain = Mock(spec=Domain)
        self.domain.uuid = "a52b873a-7ed5-4cb2-9435-0ec084f64da1"
        self.domain.enrollment = {"Tunnel": "127.0.0.1:9443", "SNP": {"ReportID": "r"}, "Commit": "c"}
        self.guest = {
            "result": "passed", "guestScratch": "removed", "scratchKey": "retired", "instanceId": "r",
            "commit": "c", "attestationSha256": "3" * 64,
        }

    def run_check(self):
        return execute(self.directory, "check", "fixture.bundle", self.domain)

    @patch("manage.subprocess.run")
    def test_one_use(self, run):
        run.return_value.stdout = json.dumps(self.guest)
        self.assertEqual(self.run_check()["vm"], "absent")
        self.domain.destroy.assert_called_once()
        with self.assertRaises(ValueError):
            self.run_check()
        run.assert_called_once()

    @patch("manage.subprocess.run")
    def test_failed_check_tears_down(self, run):
        run.side_effect = subprocess.CalledProcessError(1, "fixture")
        with self.assertRaises(subprocess.CalledProcessError):
            self.run_check()
        self.domain.destroy.assert_called_once()
        self.assertEqual(json.loads((self.directory / "state.json").read_text())["check"], "incomplete")

    @patch("manage.subprocess.run")
    def test_unobserved_deletion_reconciles_without_rerunning(self, run):
        run.return_value.stdout = json.dumps(self.guest)
        self.domain.destroy.side_effect = [ValueError("offline"), None]
        with self.assertRaises(ValueError):
            self.run_check()
        state = json.loads((self.directory / "state.json").read_text())
        self.assertEqual(state["vm"], "cleanup-pending")
        self.assertEqual(execute(self.directory, "reconcile", None, self.domain)["vm"], "absent")
        run.assert_called_once()

    def test_wrong_owner_or_writable_disk(self):
        domain = Domain({"DomainUUID": self.domain.uuid, "ManagementURI": "qemu+tls://test.invalid/system"}, "pilot")
        template = '<domain><uuid>{}</uuid><metadata><lease xmlns="urn:harness:confidential-worker:v1" id="{}"/></metadata><launchSecurity type="sev-snp"/><on_poweroff>destroy</on_poweroff><on_crash>destroy</on_crash><on_reboot>destroy</on_reboot><devices>{}</devices></domain>'
        for owner, disk in [("another", ""), ("pilot", "<disk/>")]:
            with self.subTest(owner=owner), patch.object(domain, "query", side_effect=[
                domain.uuid, domain.uuid, template.format(domain.uuid, owner, disk), "Persistent: no"
            ]) as query, self.assertRaises(ValueError):
                domain.destroy()
            self.assertTrue(all(call.args[0] != "destroy" for call in query.call_args_list))

    def test_deletion_requires_successful_empty_readback(self):
        domain = Domain({"DomainUUID": self.domain.uuid, "ManagementURI": "qemu+tls://test.invalid/system"}, "pilot")
        for observation in (domain.uuid, ValueError("unavailable"), "garbled"):
            with self.subTest(observation=observation), patch.object(domain, "inspect"), patch.object(
                domain, "query", side_effect=[domain.uuid, "", observation]
            ), self.assertRaises(ValueError):
                domain.destroy()
        with patch.object(domain, "inspect"), patch.object(domain, "query", side_effect=[domain.uuid, "", ""]) as query:
            domain.destroy()
        self.assertEqual([c.args[0] for c in query.call_args_list], ["list", "destroy", "list"])


class CheckEntryTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        self.source = root / "repo"
        self.work = root / "work"
        self.bin_dir = root / "bin"
        for path in (self.source, self.work, self.bin_dir):
            path.mkdir()

    def git(self, *args):
        return subprocess.check_output(["git", "-C", str(self.source), *args], text=True).strip()

    def test_bundle_runs_exact_full_release_against_reviewed_base(self):
        self.git("init", "-q")
        self.git("config", "user.name", "Fixture")
        self.git("config", "user.email", "fixture@localhost")
        self.git("commit", "-qm", "base", "--allow-empty")
        base = self.git("rev-parse", "HEAD")
        self.git("update-ref", "refs/remotes/origin/main", base)
        self.git("commit", "-qm", "candidate", "--allow-empty")
        commit = self.git("rev-parse", "HEAD")
        self.git("bundle", "create", str(self.work / "input.bundle"), "HEAD", "refs/remotes/origin/main")

        commands = {
            "cp": '#!/bin/sh\nmkdir -p "$3"\n',
            "xvfb-run": '#!/bin/sh\nshift\nexec "$@"\n',
            "bun": (
                '#!/bin/sh\nprintf "%s|%s|%s|%s\\n" "$*" "$(git rev-parse HEAD)" '
                '"$HARNESS_DEBT_RATCHET_BASE" "$(git rev-parse refs/heads/main)"\n'
            ),
        }
        for name, script in commands.items():
            path = self.bin_dir / name
            path.write_text(script)
            path.chmod(0o700)
        env = {**os.environ, "HOME": str(self.work), "PATH": f"{self.bin_dir}:{os.environ['PATH']}"}
        result = subprocess.run(
            [str(CHECK), str(self.work), commit], env=env, capture_output=True, text=True, check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.splitlines(), [
            f"install --prefer-offline --frozen-lockfile|{commit}|{base}|{base}",
            f"run check --release --exact --commit {commit}|{commit}|{base}|{base}",
        ])
        self.assertEqual(subprocess.check_output(
            ["git", "-C", str(self.work / "source"), "remote"], text=True), "")
