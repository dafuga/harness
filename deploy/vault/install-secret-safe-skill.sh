#!/usr/bin/env bash
set -euo pipefail

source_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
codex_config=${CODEX_HOME:-"$HOME/.codex"}
claude_config=${CLAUDE_CONFIG_DIR:-"$HOME/.claude"}
skills=(secret-safe-computer-use google-sign-in)
umask 077

for config in "$codex_config" "$claude_config"; do
    for skill in "${skills[@]}"; do
        destination="$config/skills/$skill"
        mkdir -p "$destination"
        temporary=$(mktemp "$destination/.skill.XXXXXXXX")
        trap 'rm -f "$temporary"' EXIT
        trap 'exit 1' HUP INT TERM
        cat "$source_dir/$skill/SKILL.md" > "$temporary"
        mv -f "$temporary" "$destination/SKILL.md"
        trap - EXIT HUP INT TERM
    done
done
