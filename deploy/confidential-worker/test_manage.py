import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from manage import Domain, execute


class LeaseTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.directory = Path(directory.name)
        self.domain = Mock(spec=Domain)
        self.domain.uuid = "a52b873a-7ed5-4cb2-9435-0ec084f64da1"
        self.policy = {"Tunnel": "127.0.0.1:9443", "SNP": {"ReportID": "r"}, "Commit": "c"}
        self.guest = {"result": "passed", "guestScratch": "removed", "scratchKey": "retired", "instanceId": "r",
                      "commit": "c", "attestationSha256": "3" * 64}

    def run_check(self):
        return execute(self.directory, "check", "fixture.bundle", self.domain, self.policy)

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
        self.assertEqual(execute(self.directory, "reconcile", None, self.domain, self.policy)["vm"], "absent")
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
