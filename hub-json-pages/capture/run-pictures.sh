#!/usr/bin/env bash
# Usage, from any Harness checkout: run-pictures.sh <before|after|dir> [playwright -g pattern]
# Builds that checkout's Hub, serves it on a free loopback port and saves one PNG per page state.
set -euo pipefail
out=$1; [[ $out == /* ]] || out=$HOME/hub-json-pages/$out
here=$(cd "$(dirname "$0")" && pwd); root=$(git rev-parse --show-toplevel); hub=$root/packages/hub
spec=$hub/tests/e2e/zz-hub-pictures.spec.ts
[[ -d $root/node_modules ]] || (cd "$root" && bun install --frozen-lockfile)
trap 'rm -f "$spec"' EXIT
cp "$here/zz-hub-pictures.spec.ts" "$spec"; mkdir -p "$out"; cd "$hub"
[[ -n ${SKIP_BUILD:-} ]] || flock /tmp/hub-heavy.lock bun run build
code=0
HARNESS_VERIFY=1 HUB_SHOTS=$out flock /tmp/hub-heavy.lock bun x playwright test zz-hub-pictures --workers=1 --reporter=line ${2:+-g "$2"} || code=$?
bun "$here/index.ts" "$out" "$root"
exit $code
