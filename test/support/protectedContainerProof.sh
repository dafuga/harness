#!/usr/bin/env bash
# Builds the protected image and tests it in the real ARM container. Synthetic site and phone only.
# Usage: protectedContainerProof.sh DOCKER_SOCKET   (the dedicated engine; it must be running)
set -euo pipefail
cd "$(dirname "$0")/../.."
socket=${1:?Docker socket of the dedicated engine}
[[ -S "$socket" ]] || { echo "No engine at $socket" >&2; exit 1; }
[[ -d node_modules ]] || { echo 'Install the locked dependencies first.' >&2; exit 1; }
config=$(mktemp -d)
trap 'rm -rf "$config"' EXIT
export DOCKER_CONFIG=$config
unset DOCKER_CONTEXT DOCKER_HOST
engine() { docker --host "unix://$socket" "$@"; }
[[ "$(engine info --format '{{.Architecture}}')" =~ ^(aarch64|arm64)$ ]] || { echo 'Not an ARM engine.' >&2; exit 1; }

SECONDS=0
# Only what is committed goes into the image. The Dockerfile limits its own downloads.
git archive HEAD:deploy/container-browser |
  engine build --target protected-chrome -t harness-protected-chrome:test - 2>&1 | tail -5
echo "BUILT $(git rev-parse --short HEAD) $(engine image inspect --format '{{.Id}} {{.Size}}' harness-protected-chrome:test) in ${SECONDS}s"

SECONDS=0
status=0
HARNESS_TEST_PROTECTED_CHROME_SOCKET=$socket node_modules/.bin/vitest run \
  test/protected-light.e2e.test.ts test/container-browser.e2e.test.ts || status=$?
echo "TESTED in ${SECONDS}s, exit $status"
# Every test removes its own container and volume. Anything listed here was left behind.
engine ps -a --filter name=harness-browser-chrome-test- --format 'LEFT container {{.Names}}'
engine volume ls --filter name=harness-browser-chrome-test- --format 'LEFT volume {{.Name}}'
exit "$status"
