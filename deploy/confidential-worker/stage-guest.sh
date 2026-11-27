#!/bin/bash
# Assemble a new overlay for the trusted VM image builder, never modify a running host.
set -euo pipefail
umask 022
cd "$(dirname "$0")"
target=${1:?supply a new absolute overlay directory}
image=${2:?supply the immutable local OCI image ID}
case "$target" in /*) ;; *) exit 2 ;; esac
test "${#image}" -eq 71
case "$image" in sha256:*) ;; *) exit 2 ;; esac
case "${image#sha256:}" in *[!0-9a-f]*) exit 2 ;; esac
mkdir "$target"
mkdir -p "$target/usr/local/bin" "$target/etc/harness" "$target/etc/systemd/system/multi-user.target.wants"
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -mod=readonly -trimpath \
    -o "$target/usr/local/bin/confidential-worker" .
install -m 0555 boot-worker.sh "$target/usr/local/bin/boot-confidential-worker"
install -m 0555 run-container.sh "$target/usr/local/bin/run-confidential-container"
install -m 0555 close-scratch.sh "$target/usr/local/bin/close-confidential-scratch"
install -m 0444 harness-confidential.service "$target/etc/systemd/system/"
ln -s ../harness-confidential.service "$target/etc/systemd/system/multi-user.target.wants/harness-confidential.service"
printf '%s\n' "$image" > "$target/etc/harness/check-image-id"
