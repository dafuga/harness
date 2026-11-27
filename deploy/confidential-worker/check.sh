#!/bin/sh
set -eu
umask 077
cd "$1"
git init -q source
cd source
git fetch -q --no-tags ../input.bundle HEAD
test "$(git rev-parse FETCH_HEAD)" = "$2"
git checkout -q --detach FETCH_HEAD
git config user.name 'Harness Checks'
git config user.email 'checks@localhost'
cp -R /opt/cache/bun "$HOME/.bun"
cp -R /opt/cache/cargo "$HOME/.cargo"
chmod -R u+rwX "$HOME/.bun" "$HOME/.cargo"
bun install --offline --frozen-lockfile
exec xvfb-run -a bun run check
