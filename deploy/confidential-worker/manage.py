#!/usr/bin/env python3
"""Mac controller for one enrolled, transient libvirt guest. All output is metadata."""
import fcntl
import json
import os
from pathlib import Path
import re
import signal
import stat
import subprocess
import sys
from uuid import UUID
from xml.etree import ElementTree

ROOT = Path.home() / ".config/harness/confidential-workers"
NS = "{urn:harness:confidential-worker:v1}"
BINARY = Path(__file__).resolve().with_name("confidential-worker")
ENV = {"PATH": "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin", "HOME": str(Path.home()), "LC_ALL": "C"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def private(path, mode):
    info = path.lstat()
    require(info.st_uid == os.getuid() and info.st_mode == mode, "invalid local enrollment permissions")


def store(path, record):
    temp = path.with_suffix(".new")
    with temp.open("w", encoding="utf-8") as stream:
        json.dump(record, stream)
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temp, path)


class Domain:
    def __init__(self, enrollment, lease_id):
        self.enrollment = enrollment
        self.uri = enrollment["ManagementURI"]
        self.uuid = str(UUID(enrollment["DomainUUID"]))
        self.lease_id = lease_id
        require(re.fullmatch(r"qemu\+tls://[a-zA-Z0-9.-]+/system", self.uri), "invalid management URI")

    def query(self, *args):
        result = subprocess.run(
            ["virsh", "-c", self.uri, *args], env=ENV, stdin=subprocess.DEVNULL,
            capture_output=True, timeout=30, check=False,
        )
        require(result.returncode == 0, "hypervisor observation unavailable")
        return result.stdout.decode("utf-8")

    def exists(self):
        return self.uuid in {str(UUID(line.strip())) for line in self.query("list", "--all", "--uuid").splitlines() if line.strip()}

    def inspect(self):
        require(self.exists(), "enrolled VM absent")
        xml = ElementTree.fromstring(self.query("dumpxml", self.uuid))
        marker = xml.find("./metadata/" + NS + "lease")
        require(xml.findtext("uuid") == self.uuid and marker is not None and marker.get("id") == self.lease_id,
                "VM ownership mismatch")
        require(all(xml.findtext(name) == "destroy" for name in ("on_poweroff", "on_crash", "on_reboot")),
                "VM shutdown must destroy this lease")
        security = xml.find("launchSecurity")
        require(security is not None and security.get("type") == "sev-snp", "SNP launch required")
        require(xml.find("./os/nvram") is None, "persistent firmware storage present")
        info = self.query("dominfo", self.uuid)
        require(re.search(r"^Persistent:\s+no\s*$", info, re.M), "VM must be transient")
        require(all(d.find("readonly") is not None for d in xml.findall("./devices/disk")), "writable disk present")
        require(all(xml.find("./devices/" + name) is None for name in ("filesystem", "hostdev", "shmem", "tpm", "pstore")),
                "unapproved guest device")

    def destroy(self):
        if self.exists():
            self.inspect()
            self.query("destroy", self.uuid)
        require(not self.exists(), "VM deletion unconfirmed")


def reconcile(state, domain):
    previous = json.loads(state.read_text())
    require(previous["domain"] == domain.uuid, "cleanup ownership mismatch")
    if previous["vm"] != "absent":
        domain.destroy()
        previous["vm"] = "absent"
        store(state, previous)
    return previous


def check_guest(directory, enrollment, bundle):
    command = [str(BINARY), "check", str(directory / "lease.json"), enrollment["Tunnel"], bundle]
    result = subprocess.run(
        command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        env=ENV, timeout=10830, check=True,
    )
    guest = json.loads(result.stdout)
    expected = {
        "result": "passed", "guestScratch": "removed", "scratchKey": "retired",
        "commit": enrollment["Commit"], "instanceId": enrollment["SNP"]["ReportID"],
    }
    require(all(guest.get(key) == value for key, value in expected.items()), "guest proof incomplete")
    require(re.fullmatch(r"[0-9a-f]{64}", guest["attestationSha256"]), "guest proof incomplete")
    return {
        "check": "passed", "commit": guest["commit"], "attestation": guest["attestationSha256"],
        "guestScratch": "removed", "scratchKey": "retired",
    }


def execute(directory, mode, bundle, domain):
    state = directory / "state.json"
    if mode == "reconcile":
        return reconcile(state, domain)
    require(not state.exists(), "lease already claimed")
    domain.inspect()
    record = {"domain": domain.uuid, "vm": "cleanup-pending", "check": "incomplete"}
    store(state, record)
    try:
        record.update(check_guest(directory, domain.enrollment, bundle))
    finally:
        try:
            store(state, record)
        finally:
            domain.destroy()
        record["vm"] = "absent"
        store(state, record)
    return record


def main(args):
    mode, lease_id, *rest = args
    require((mode == "check" and len(rest) == 1) or (mode == "reconcile" and not rest), "invalid invocation")
    require(re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}", lease_id), "invalid lease ID")
    directory = ROOT / lease_id
    private(ROOT, stat.S_IFDIR | 0o700)
    private(directory, stat.S_IFDIR | 0o700)
    private(directory / "lease.json", stat.S_IFREG | 0o600)
    enrollment = json.loads((directory / "lease.json").read_text())
    require(isinstance(enrollment.get("SNP"), dict), "free-server SNP enrollment required")
    with (directory / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        record = execute(directory, mode, rest[0] if rest else None, Domain(enrollment, lease_id))
    print(json.dumps(record))
    return 0 if record["check"] == "passed" and record["vm"] == "absent" else 1


if __name__ == "__main__":
    os.umask(0o077)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(1))
    try:
        sys.exit(main(sys.argv[1:]))
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError, ElementTree.ParseError):
        print("Confidential lease incomplete. Check local enrollment and reconcile its cleanup receipt.", file=sys.stderr)
        sys.exit(1)
