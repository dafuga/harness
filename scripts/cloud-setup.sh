#!/bin/sh
# Run in an environment with Bun and Chromium's system libraries already available.
# Older /bin/sh implementations do not support pipefail.
if (set -o pipefail) 2>/dev/null; then
	set -euo pipefail
else
	set -eu
fi

CDPATH= cd -- "$(dirname -- "$0")/.."
bun install --frozen-lockfile --network-concurrency 1
# Use the CLI from this checkout's lockfile to install its matching browser revision.
bun node_modules/playwright/cli.js install --only-shell chromium
