#!/bin/bash
# Build locally from an explicitly selected public Harness toolchain commit.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
root=$(git rev-parse --show-toplevel)
rev=$(git -C "$root" rev-parse --verify "${1:?supply reviewed public toolchain revision}^{commit}")
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/manifests"
git -C "$root" archive --output="$stage/rust.tar" "$rev" -- Cargo.toml Cargo.lock crates/impact-kernel/Cargo.toml
tar -xf "$stage/rust.tar" -C "$stage"
rm "$stage/rust.tar"
git -C "$root" archive --output="$stage/bun.tar" "$rev" -- package.json bun.lock ':(glob)packages/*/package.json'
tar -xf "$stage/bun.tar" -C "$stage/manifests"
rm "$stage/bun.tar"
cp Dockerfile check.sh "$stage"
docker build --platform linux/amd64 --tag "harness-confidential-check:${rev}" "$stage"
