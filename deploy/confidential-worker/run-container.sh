#!/bin/bash
# Installed in the immutable guest, alongside the controller. Never installed on the host.
set -euo pipefail
umask 077
dir=$1
commit=$2
image=$(cat /etc/harness/check-image-id)
case "$dir" in /run/harness-scratch/harness-confidential-*) ;; *) exit 1 ;; esac
test "$(findmnt -n -o SOURCE --target "$dir")" = /dev/mapper/harness-scratch
test "$(docker image inspect --format '{{.Id}}' "$image")" = "$image"
chown 65532:65532 "$dir" "$dir/input.bundle"
# Keep the Xvfb launcher below PID 1 so it receives the display-ready signal.
exec docker run --rm --init --pull never --name harness-check --network none --read-only \
  --cap-drop ALL --security-opt no-new-privileges --user 65532:65532 --log-driver none \
  --mount "type=bind,src=$dir,dst=/work" --tmpfs /tmp:rw,nosuid,nodev,mode=1777 \
  --shm-size 1g --env HOME=/work --env CI=1 --env CARGO_NET_OFFLINE=true \
  --env GIT_TERMINAL_PROMPT=0 "$image" /work "$commit"
