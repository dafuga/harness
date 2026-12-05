// @harness-uid u_kw7hf3onif
import type { JudgeLink } from './judgeHost.types';
import { quoted } from './judgeLinks';

const head = (link: JudgeLink) => [
	'set -eu',
	// The connection lands where its login did, which the judging account may not read.
	'cd /',
	'export PATH="$HOME/.local/bin:$HOME/.bun/bin:$PATH"',
	`folder=${quoted(link.folder)}`,
	'repo="$folder/repo.git"'
];

const failed = '{ tail -n 30 "$run/install.log" >&2; exit 70; }';

/**
 * What a fresh checkout lacks and a tree that has run its tests holds: the locked packages, and
 * the config SvelteKit generates for each package whose tsconfig extends it. Git carries
 * neither, and a part of such a package cannot be loaded without it.
 */
const prepared = [
	'if [ -f bun.lock ]; then',
	`  bun install --frozen-lockfile >"$run/install.log" 2>&1 || ${failed}`,
	'fi',
	'for config in packages/*/tsconfig.json; do',
	'  kit=${config%/tsconfig.json}',
	`  if [ -f "$config" ] && grep -q '"\\./\\.svelte-kit/tsconfig\\.json"' "$config" && [ ! -f "$kit/.svelte-kit/tsconfig.json" ]; then`,
	`    (cd "$kit" && bun run svelte-kit sync) >>"$run/install.log" 2>&1 || ${failed}`,
	'  fi',
	'done'
];

/**
 * Pure: make the host ready for a push: its bare repository, which borrows the objects of the
 * checkout there, and no run or ref left by a hand-over that was cut off more than a day ago.
 */
export function prepareScript(link: JudgeLink) {
	const borrow = link.checkout
		? [`echo ${quoted(`${link.checkout}/.git/objects`)} >"$repo/objects/info/alternates"`]
		: [];
	return [
		...head(link),
		'mkdir -p "$folder/runs"',
		'[ -d "$repo" ] || git init -q --bare "$repo"',
		...borrow,
		'find "$folder/runs" -mindepth 1 -maxdepth 1 -mmin +1440 -exec rm -rf {} +',
		'git -C "$repo" worktree prune',
		'old=$(( $(date +%s) - 86400 ))',
		`git -C "$repo" for-each-ref --format='%(refname)' refs/harness/judge | while read -r ref; do`,
		'  made=${ref#refs/harness/judge/}; made=${made%%-*}',
		'  [ "$made" -ge "$old" ] || git -C "$repo" update-ref -d "$ref"',
		'done'
	].join('\n');
}

/**
 * Pure: one handed-over run: unpack what was sent, check the pushed tree out, prepare it, run
 * the command there and send "$run/result" back. The tree, its refs and the run
 * folder go whatever happens. Only the result leaves on stdout.
 */
export function runScript(link: JudgeLink, id: string, from: string, command: string) {
	return [
		...head(link),
		`export HARNESS_JUDGE_HANDED_FROM=${quoted(from)}`,
		`id=${quoted(id)}`,
		'run="$folder/runs/$id"',
		'cleanup() {',
		'  cd /',
		'  git -C "$repo" worktree remove --force "$run/tree" >/dev/null 2>&1 || true',
		`  git -C "$repo" for-each-ref --format='%(refname)' "refs/harness/judge/$id" | while read -r ref; do git -C "$repo" update-ref -d "$ref"; done`,
		'  rm -rf "$run"',
		'}',
		'trap cleanup EXIT',
		'mkdir -p "$run/in" "$run/result"',
		// A folder reached through a link has one name in every path the run leaves.
		'run=$(cd "$run" && pwd -P)',
		'tar -C "$run/in" -xf -',
		'git -C "$repo" worktree add -q --detach "$run/tree" "refs/harness/judge/$id/work" >&2',
		'cd "$run/tree"',
		...prepared,
		'pwd -P >"$run/result/tree-path"',
		'printf "%s\\n" "$run/result" >"$run/result/result-path"',
		command,
		'tar -C "$run/result" -cf - .'
	].join('\n');
}
