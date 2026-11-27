#!/bin/bash
set -euo pipefail
umask 077
cd "$1"
git init -q source
cd source
git fetch -q --no-tags ../input.bundle \
  HEAD:refs/harness/candidate refs/remotes/origin/main:refs/heads/main
test "$(git rev-parse refs/harness/candidate)" = "$2"
git merge-base --is-ancestor refs/heads/main "$2"
git checkout -q --detach "$2"
HARNESS_DEBT_RATCHET_BASE=$(git rev-parse refs/heads/main)
export HARNESS_DEBT_RATCHET_BASE
git config user.name 'Harness Checks'
git config user.email 'checks@localhost'
cp -R /opt/cache/bun "$HOME/.bun"
cp -R /opt/cache/cargo "$HOME/.cargo"
chmod -R u+rwX "$HOME/.bun" "$HOME/.cargo"
printf '[net]\noffline = true\n' > "$HOME/.cargo/config.toml"
bun install --prefer-offline --frozen-lockfile
exec xvfb-run -a bun run check --release --exact --commit "$2"
