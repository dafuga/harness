// @harness-uid u_sbz3zzk4fx
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { checkGit } from './checkGit';
import type { RemoteCheckOutcome } from './checkRouting.types';
import type { CheckRequest, CheckResult } from './sharedCheck.types';

const defaultTrackerBin = join(homedir(), '.local', 'bin', 'tracker');

export function dispatchRemoteCheck(
	target: string,
	request: CheckRequest
): RemoteCheckOutcome | undefined {
	if (!/^[0-9a-f]{40}$/.test(request.commit)) return undefined;
	const bundle = buildCandidateBundle(request.repo, request.commit);
	const sshArgs = [
		'/usr/bin/ssh',
		'-T',
		'-o',
		'BatchMode=yes',
		'-o',
		'StrictHostKeyChecking=yes',
		'-o',
		'ConnectTimeout=5',
		'-o',
		'ServerAliveInterval=10',
		'-o',
		'ServerAliveCountMax=3',
		'--',
		target,
		remoteCheckScript(request, Boolean(bundle))
	];
	const [command, ...args] =
		Number(process.env.TRACKER_RUN_ID) > 0
			? [defaultTrackerBin, 'host-work', 'ssh', target, '--', ...sshArgs]
			: sshArgs;
	const child = spawnSync(command!, args, {
		input: bundle,
		timeout: 3_600_000,
		maxBuffer: 8 * 1024 * 1024,
		stdio: ['pipe', 'pipe', 'inherit']
	});
	const parsed = parseRemoteResult(child.stdout ? child.stdout.toString('utf8') : '');
	return parsed ? { target, result: parsed } : undefined;
}

export function remoteCheckScript(request: CheckRequest, hasBundle: boolean): string {
	const { commit, item, priority, release, exact } = request;
	if (!/^[0-9a-f]{40}$/.test(commit) || (item && !/^[a-z0-9]{6,12}$/.test(item))) return 'exit 75';
	const checkArgs = [
		'bun scripts/shared-checks.ts --commit',
		`'${commit}'`,
		...(item ? [`--item '${item}'`] : []),
		`--priority '${priority}'`,
		...(release ? ['--release'] : []),
		...(exact ? ['--exact'] : []),
		'--json'
	].join(' ');
	return [
		'export PATH="$HOME/.bun/bin:$HOME/.cargo/bin:$HOME/.local/bin:$PATH"',
		'export HARNESS_SHARED_CHECK_ROUTED=1 GIT_TERMINAL_PROMPT=0 GIT_LFS_SKIP_SMUDGE=1',
		'repo="$HOME/projects/harness"',
		'scratch="$(mktemp -d "${TMPDIR:-/tmp}/harness-shared-check.XXXXXX")" || exit 75',
		'cleanup() { cd /; git -C "$repo" worktree remove --force "$scratch/checkout" 2>/dev/null; rm -rf "$scratch"; }',
		'trap cleanup EXIT',
		"trap 'exit 130' HUP INT TERM",
		...(hasBundle ? ['cat > "$scratch/check.bundle" || exit 75'] : []),
		'git -C "$repo" fetch -q --no-tags --no-auto-gc --no-write-fetch-head https://github.com/dafuga/harness.git "+refs/heads/main:refs/harness/routed-base" || true',
		...(hasBundle
			? [
					`git -C "$repo" fetch -q --no-tags "$scratch/check.bundle" '${commit}:refs/harness/routed/${commit}' || exit 75`
				]
			: []),
		`git -C "$repo" cat-file -e '${commit}^{commit}' || exit 75`,
		`git -C "$repo" worktree add -q --detach "$scratch/checkout" '${commit}' || exit 75`,
		'cd "$scratch/checkout" || exit 75',
		'[ -f scripts/shared-checks.ts ] || exit 75',
		'[ -d "$repo/node_modules" ] && [ ! -e node_modules ] && ln -s "$repo/node_modules" node_modules',
		checkArgs
	].join('\n');
}

function buildCandidateBundle(repo: string, commit: string): Buffer | undefined {
	const boundary = findBaseBoundary(repo, commit);
	if (!boundary || boundary === commit) return undefined;
	const count = Number(checkGit(repo, ['rev-list', '--count', `${boundary}..${commit}`]));
	if (!Number.isFinite(count) || count <= 0) return undefined;
	const git = process.platform === 'darwin' ? '/usr/bin/git' : 'git';
	const bundled = spawnSync(git, ['-C', repo, 'bundle', 'create', '-', `${boundary}..${commit}`], {
		timeout: 30_000,
		maxBuffer: 64 * 1024 * 1024
	});
	return bundled.status === 0 && bundled.stdout.length > 0 ? bundled.stdout : undefined;
}

function findBaseBoundary(repo: string, commit: string): string | undefined {
	for (const ref of ['refs/remotes/origin/main', 'refs/heads/main']) {
		try {
			return checkGit(repo, ['merge-base', ref, commit]);
		} catch {
			// Try the next local reference for bundle boundary computation.
		}
	}
	return undefined;
}

function parseRemoteResult(stdout: string): (CheckResult & { commit?: string }) | undefined {
	const lines = stdout
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean);
	for (let index = lines.length - 1; index >= 0; index -= 1) {
		try {
			const parsed = JSON.parse(lines[index]!) as CheckResult & { commit?: string };
			if (
				parsed &&
				['passed', 'failed', 'blocked', 'cancelled'].includes(parsed.status) &&
				Array.isArray(parsed.checks)
			)
				return parsed;
		} catch {
			// Ignore non-JSON lines emitted before the final result payload.
		}
	}
	return undefined;
}
