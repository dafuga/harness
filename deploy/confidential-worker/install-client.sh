#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
dest="$HOME/.local/libexec/harness/confidential"
mkdir -p "$dest"
stage=$(mktemp -d "$dest/.install.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
go build -mod=readonly -trimpath -o "$stage/confidential-worker" .
install -m 0500 manage.py "$stage/manage.py"
mv "$stage/confidential-worker" "$dest/confidential-worker"
mv "$stage/manage.py" "$dest/manage.py"
