#!/bin/bash
# Production addresses only. No policy changes, temporary Workers or owner key export.
set -euo pipefail
umask 077
support=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d /tmp/protected-live.XXXXXXXX)
finish() {
    case "$work" in /tmp/protected-live.????????) rm -rf -- "$work";; esac
}
trap finish EXIT
trap 'exit 130' INT TERM
bun -e "import { ingress } from '$support/../deployed.ts'; await ingress()"
echo 'Production Hub, broker and Duet HTTPS JSON checks passed'
ln -s "$PWD/node_modules" "$work/node_modules"
node_modules/.bin/esbuild "$support/scope.ts" --bundle --platform=node --format=esm --packages=external --outfile="$work/scope.mjs"
node "$work/scope.mjs" "$support" "$work"
