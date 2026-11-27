#!/bin/bash
# Invoked once by the measured guest init. The kernel, command line, root and
# this script must all be covered by the Mac's independently calculated policy.
set -euo pipefail
umask 077
ulimit -c 0
test "$(wc -l < /proc/swaps)" -eq 1
test "$(cat /proc/sys/kernel/kexec_load_disabled)" = 1
test -c /dev/sev-guest
# An environment file supplied by the host could change the executable loader.
# The two workload identifiers are the only values parsed from measured boot.
CHECK_COMMIT=$(tr ' ' '\n' < /proc/cmdline | sed -n 's/^harness.commit=//p')
CHECK_BUNDLE_SHA256=$(tr ' ' '\n' < /proc/cmdline | sed -n 's/^harness.bundle=//p')
test "${#CHECK_COMMIT}" -eq 40
test "${#CHECK_BUNDLE_SHA256}" -eq 64
case "$CHECK_COMMIT$CHECK_BUNDLE_SHA256" in *[!0-9a-f]*) exit 1 ;; esac
export CHECK_COMMIT CHECK_BUNDLE_SHA256
test ! -e /run/harness-ram
mkdir -m 0700 /run/harness-ram /run/harness-scratch
loop=
cleanup() {
    set +e
    docker rm -f harness-check >/dev/null 2>&1
    umount /run/harness-scratch
    cryptsetup close harness-scratch
    if [ -n "$loop" ]; then losetup -d "$loop"; fi
    umount /run/harness-ram
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP
mount -t tmpfs -o size=50%,mode=0700,nodev,nosuid tmpfs /run/harness-ram
bytes=$(df -B1 --output=avail /run/harness-ram | tail -1)
truncate -s "$bytes" /run/harness-ram/scratch
loop=$(losetup --find --show /run/harness-ram/scratch)
cryptsetup open --type plain --cipher aes-xts-plain64 --key-size 512 \
    --key-file /dev/urandom --keyfile-size 64 "$loop" harness-scratch
mkfs.ext4 -q /dev/mapper/harness-scratch
mount -o nosuid,nodev /dev/mapper/harness-scratch /run/harness-scratch
TMPDIR=/run/harness-scratch /usr/local/bin/confidential-worker guest-snp
