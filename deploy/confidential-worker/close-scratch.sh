#!/bin/bash
set -euo pipefail
test "$(findmnt -n -o SOURCE --mountpoint /run/harness-scratch)" = /dev/mapper/harness-scratch
umount /run/harness-scratch
cryptsetup close harness-scratch
test ! -e /dev/mapper/harness-scratch
