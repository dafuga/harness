#!/bin/sh
set -eu
test "$(findmnt -n -o SOURCE --mountpoint /run/harness-scratch)" = /dev/mapper/harness-scratch
umount /run/harness-scratch
cryptsetup close harness-scratch
test ! -e /dev/mapper/harness-scratch
