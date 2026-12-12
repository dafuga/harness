// @harness-uid u_r7qgepnoax
import type { RemoteCheckTarget } from './trackerLandingRemote.types';

/**
 * The remote landing check runs detached from SSH, keyed by item, head and base. The SSH
 * session only watches it, so a dropped connection loses nothing: the next connection
 * reattaches. A check that no session watches for `abandonSeconds` is stopped.
 * Every value interpolated here is validated by the caller.
 */

const checkDir = ({ id, head, base }: RemoteCheckTarget) =>
	`dir="$HOME/.cache/harness/land-checks/${id}-${head}-${base ?? 'main'}"`;

const environment = [
	'export PATH="$HOME/.bun/bin:$HOME/.cargo/bin:/opt/homebrew/bin:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"',
	'export GIT_TERMINAL_PROMPT=0 GIT_LFS_SKIP_SMUDGE=1'
];

export function remoteCancelScript(target: RemoteCheckTarget): string {
	return [
		checkDir(target),
		`[ "$(cat "$dir/owner" 2>/dev/null)" = '${target.session ?? 'none'}' ] && : > "$dir/cancel"`,
		'exit 0'
	].join('\n');
}

export function remoteCheckScript(target: RemoteCheckTarget): string {
	return [
		...environment,
		checkDir(target),
		`session='${target.session ?? 'none'}'`,
		'mkdir -p "${dir%/*}" || exit 75',
		'alive() { pid="$(cat "$dir/pid" 2>/dev/null)"; [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; }',
		'reset_dir() { rm -f "$dir/rc" "$dir/rc.tmp" "$dir/pid" "$dir/out" "$dir/err" "$dir/cancel" "$dir/owner" "$dir/heartbeat" "$dir/run.sh"; rmdir "$dir" 2>/dev/null; }',
		'n=0; while [ -d "$dir" ] && [ ! -f "$dir/pid" ] && [ ! -f "$dir/rc" ] && [ "$n" -lt 50 ]; do sleep 0.1; n=$((n + 1)); done',
		// A finished failure belongs to the session that watched it; a later landing reruns it.
		'if [ -f "$dir/rc" ]; then [ "$(cat "$dir/rc")" = 0 ] || [ "$(cat "$dir/owner" 2>/dev/null)" = "$session" ] || reset_dir',
		'elif [ -d "$dir" ] && ! alive; then reset_dir; fi',
		'if mkdir "$dir" 2>/dev/null; then',
		': > "$dir/heartbeat"',
		`cat > "$dir/run.sh" <<'HARNESS_LAND_RUN'`,
		runnerScript(target),
		'HARNESS_LAND_RUN',
		'nohup bash "$dir/run.sh" "$dir" </dev/null >"$dir/out" 2>"$dir/err" &',
		'echo "$!" > "$dir/pid"',
		'fi',
		'[ ! -f "$dir/cancel" ] || exit 143',
		'printf %s "$session" > "$dir/owner"; touch "$dir/heartbeat"',
		...disconnectWatcher,
		'while [ ! -f "$dir/rc" ]; do alive || [ -f "$dir/rc" ] || exit 75; touch "$dir/heartbeat"; sleep 1; done',
		'tail -c 65536 "$dir/err" >&2',
		'cat "$dir/out"',
		'exit "$(cat "$dir/rc")"'
	].join('\n');
}

/** Stops watching (never the check) once sshd closes the session's input. */
const disconnectWatcher = [
	"trap 'exit 129' HUP TERM INT",
	'trap \'[ -n "${watch_pid:-}" ] && kill "$watch_pid" 2>/dev/null\' EXIT',
	'exec 3<&0',
	'if [ -p /dev/stdin ] || [ -S /dev/stdin ]; then if bun -e \'process.stdin.on("end",()=>process.exit(1));process.stdin.resume();setTimeout(()=>process.exit(0),20)\' <&3 2>/dev/null; then (while IFS= read -r _ <&3; do :; done; kill -TERM $$) >/dev/null 2>&1 & watch_pid=$!; fi; fi',
	'exec 3<&-'
];

function runnerScript({ id, head, tree, repoName, abandonSeconds = 1800 }: RemoteCheckTarget) {
	return [
		"trap '' HUP",
		'dir="$1"',
		'kill_tree() { for c in $(pgrep -P "$1" 2>/dev/null); do kill_tree "$c"; done; kill -TERM "$1" 2>/dev/null || true; }',
		'beat() { stat -c %Y "$dir/heartbeat" 2>/dev/null || stat -f %m "$dir/heartbeat" 2>/dev/null || echo 0; }',
		`repo="$HOME/projects/${repoName}"`,
		'scratch=',
		'finish() { rc=$?; cd /; if [ -n "$scratch" ]; then git -C "$repo" worktree remove --force "$scratch/checkout" 2>/dev/null; rm -rf -- "$scratch" 2>/dev/null; git -C "$repo" worktree prune 2>/dev/null; fi; echo "$rc" > "$dir/rc.tmp"; mv "$dir/rc.tmp" "$dir/rc"; }',
		'trap finish EXIT',
		"trap 'exit 143' TERM INT",
		`check() { exec bun run check --item '${id}' --commit '${head}' --exact --json "$@"; }`,
		'work() {',
		'[ -d "$repo/.git" ] || exit 75',
		`git -C "$repo" fetch -q --no-tags --no-auto-gc --no-write-fetch-head origin '${head}' || exit 75`,
		`[ "$(git -C "$repo" rev-parse '${head}^{tree}')" = '${tree}' ] || exit 75`,
		`git -C "$repo" worktree add -q --detach "$scratch/checkout" '${head}' || exit 75`,
		'cd "$scratch/checkout" || exit 75',
		'if [ -f bun.lock ] || [ -f bun.lockb ]; then bun install --frozen-lockfile --network-concurrency 1 >&2 || exit 75; elif [ -f package.json ]; then bun install --network-concurrency 1 >&2 || exit 75; fi',
		'check',
		'}',
		'scratch="$(mktemp -d "${TMPDIR:-/tmp}/harness-land-check.XXXXXX")" || exit 75',
		'supervise() {',
		'( "$@" ) &',
		'work_pid=$!',
		'while kill -0 "$work_pid" 2>/dev/null; do',
		`if [ -f "$dir/cancel" ] || [ "$(($(date +%s) - $(beat)))" -gt ${Math.trunc(abandonSeconds)} ]; then kill_tree "$work_pid"; wait "$work_pid"; exit 143; fi`,
		'sleep 1',
		'done',
		'wait "$work_pid"',
		'}',
		'supervise work; rc=$?',
		'[ "$rc" = 75 ] && [ ! -f "$dir/cancel" ] || exit "$rc"',
		// Only the submission client emits this marker. Never repeat submission or setup.
		`request="$(sed -n 's/^Orphaned exact check \\([0-9a-f-]*\\)$/\\1/p' "$dir/err")"`,
		'[ -n "$request" ] && cd "$scratch/checkout" || exit 75',
		'supervise check --watch "$request"'
	].join('\n');
}
