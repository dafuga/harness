#!/bin/sh
# Idempotent zero-secret bootstrap for a fresh cloud Linux/macOS machine.
# Installs Bun if missing, installs locked dependencies, exposes harness and
# tracker shims in HARNESS_BIN_DIR (default ~/.local/bin), and runs a preflight.
# Older /bin/sh implementations do not support pipefail.
if (set -o pipefail) 2>/dev/null; then
	set -euo pipefail
else
	set -eu
fi

usage() {
	cat <<'EOF'
Usage: scripts/cloud-bootstrap.sh [--with-browser] [--bin-dir <dir>] [--help]

Options:
  --with-browser   Also install Playwright's Chromium shell via scripts/cloud-setup.sh.
  --bin-dir <dir>  Install harness and tracker shims into <dir> (default: ~/.local/bin).
  -h, --help       Show this help text.
EOF
}

with_browser=0
bin_dir="${HARNESS_BIN_DIR:-${HOME:?HOME must be set}/.local/bin}"

while [ "$#" -gt 0 ]; do
	case "$1" in
		--with-browser)
			with_browser=1
			shift
			;;
		--bin-dir)
			if [ "$#" -lt 2 ] || [ -z "$2" ]; then
				printf 'cloud-bootstrap: --bin-dir requires a non-empty path\n' >&2
				exit 2
			fi
			bin_dir="$2"
			shift 2
			;;
		-h|--help)
			usage
			exit 0
			;;
		*)
			printf 'cloud-bootstrap: unknown option: %s\n' "$1" >&2
			usage >&2
			exit 2
			;;
	esac
done

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd -P)
bun_install_dir="${BUN_INSTALL:-$HOME/.bun}"

find_bun() {
	if command -v bun >/dev/null 2>&1; then
		command -v bun
		return 0
	fi
	if [ -x "$bun_install_dir/bin/bun" ]; then
		printf '%s\n' "$bun_install_dir/bin/bun"
		return 0
	fi
	return 1
}

if ! bun_bin=$(find_bun); then
	if [ -n "${HARNESS_BUN_INSTALL_CMD:-}" ]; then
		sh -c "$HARNESS_BUN_INSTALL_CMD"
	elif command -v curl >/dev/null 2>&1; then
		# Finish the download before running any of its commands.
		installer=$(curl -fsSL https://bun.sh/install)
		sh <<EOF
$installer
EOF
	else
		printf 'cloud-bootstrap: bun not found and curl is unavailable to install it\n' >&2
		exit 1
	fi
	if ! bun_bin=$(find_bun); then
		printf 'cloud-bootstrap: bun install finished but bun executable was not found\n' >&2
		exit 1
	fi
fi

bun_dir=$(dirname -- "$bun_bin")
PATH="$bun_dir:$PATH"
export PATH

if [ "$with_browser" -eq 1 ]; then
	sh "$repo_root/scripts/cloud-setup.sh"
else
	(
		cd "$repo_root"
		"$bun_bin" install --frozen-lockfile --network-concurrency 1
	)
fi

sh_quote() {
	printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"
}

write_shim() {
	target="$1"
	body="$2"
	tmp="${target}.tmp.$$"
	trap 'rm -f "$tmp"' EXIT INT TERM
	printf '%s\n' "$body" >"$tmp"
	chmod 755 "$tmp"
	mv -f "$tmp" "$target"
	trap - EXIT INT TERM
}

mkdir -p "$bin_dir"
bin_dir_abs=$(CDPATH= cd -- "$bin_dir" && pwd -P)

quoted_bun=$(sh_quote "$bun_bin")
quoted_cli=$(sh_quote "$repo_root/src/cli/index.ts")
quoted_harness=$(sh_quote "$bin_dir_abs/harness")

harness_shim="#!/bin/sh
set -eu
exec ${quoted_bun} run ${quoted_cli} \"\$@\""

tracker_shim="#!/bin/sh
set -eu
export HARNESS_TRACKER_CONFIG=\"\${HARNESS_TRACKER_CONFIG:-\$HOME/.config/harness/tracker.json}\"
exec ${quoted_harness} tracker \"\$@\""

write_shim "$bin_dir_abs/harness" "$harness_shim"
write_shim "$bin_dir_abs/tracker" "$tracker_shim"

version=$("$bin_dir_abs/harness" --version)
"$bin_dir_abs/tracker" help >/dev/null

printf 'cloud-bootstrap: ready (checkout=%s, bun=%s, bin=%s, harness=%s)\n' \
	"$repo_root" "$bun_bin" "$bin_dir_abs" "$version"
case ":$PATH:" in
	*":$bin_dir_abs:"*) ;;
	*) printf 'cloud-bootstrap: add %s to PATH to run harness and tracker directly\n' "$bin_dir_abs" ;;
esac
