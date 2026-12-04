#!/bin/sh
# Run in an environment with Bun and Chromium's system libraries already available.
set -eu

CDPATH= cd -- "$(dirname -- "$0")/.."
bun install --frozen-lockfile --network-concurrency 1
# Use the CLI from this checkout's lockfile to install its matching browser revision.
bun node_modules/playwright/cli.js install --only-shell chromium
