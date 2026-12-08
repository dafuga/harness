// @harness-uid u_r7qgepnoax
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import type { CheckedReceipt, Checkout, PullSummary } from './trackerLandPull.types';

const oid = z.string().regex(/^[a-f0-9]{40}$/);
const safeHost = /^[a-z0-9][a-z0-9.-]{0,79}$/i;
const safeItem = /^[a-z0-9-]{1,80}$/i;
const safeName = /^[a-z0-9._-]{1,80}$/i;
const hostHint = /Submit the exact candidates on ([a-z0-9][a-z0-9.-]{0,79})\b/i;

const passedReceipt = z.object({
	schemaVersion: z.literal(1),
	status: z.literal('passed'),
	mode: z.enum(['focused', 'release']),
	checks: z.array(z.object({ id: z.string().min(1) })).min(1),
	base: oid,
	commit: oid,
	testedCommit: oid,
	tree: oid
});

const blockedReceipt = z.object({
	schemaVersion: z.literal(1),
	status: z.literal('blocked'),
	requiredHost: z.string().regex(safeHost).optional(),
	detail: z.string().optional()
});

export function verifyCheckReceipt(
	output: string,
	head: string,
	base: string,
	expectedTree: string
): CheckedReceipt {
	const receipt = passedReceipt.parse(parseReceiptJson(output));
	if (
		receipt.commit !== head ||
		receipt.testedCommit !== head ||
		receipt.base !== base ||
		receipt.tree !== expectedTree
	)
		throw new ExpectedCliError('Shared check did not verify the exact landing tree');
	return { mode: receipt.mode, checkCount: receipt.checks.length, tree: receipt.tree };
}

export function e2eRequiredHost(stdout: string): string | undefined {
	try {
		const parsed = blockedReceipt.safeParse(parseReceiptJson(stdout));
		if (!parsed.success) return undefined;
		const candidate = parsed.data.requiredHost ?? hostHint.exec(parsed.data.detail ?? '')?.[1];
		if (!candidate || !safeHost.test(candidate) || candidate === localTrackerNode())
			return undefined;
		return candidate;
	} catch {
		return undefined;
	}
}

export function remoteCheckInvocation(
	host: string,
	target: { id: string; head: string; tree: string; repoName: string }
): { bin: string; args: string[] } {
	if (
		!safeHost.test(host) ||
		!safeItem.test(target.id) ||
		!oid.safeParse(target.head).success ||
		!oid.safeParse(target.tree).success ||
		!safeName.test(target.repoName)
	)
		throw new ExpectedCliError('Invalid remote shared check routing target');
	const sshArgs = [
		'-o',
		'BatchMode=yes',
		'-o',
		'StrictHostKeyChecking=yes',
		'-o',
		'ConnectTimeout=10',
		'-o',
		'ServerAliveInterval=30',
		'-o',
		'ServerAliveCountMax=20',
		'--',
		host,
		remoteCheckScript(target)
	];
	if (Number(process.env.TRACKER_RUN_ID) > 0) {
		const local = join(homedir(), '.local', 'bin', 'tracker');
		return {
			bin: existsSync(local) ? local : 'tracker',
			args: ['host-work', 'ssh', host, '--', 'ssh', ...sshArgs]
		};
	}
	return { bin: 'ssh', args: sshArgs };
}

function remoteCheckScript({
	id,
	head,
	tree,
	repoName
}: {
	id: string;
	head: string;
	tree: string;
	repoName: string;
}) {
	return [
		'export PATH="$HOME/.bun/bin:$HOME/.cargo/bin:/opt/homebrew/bin:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"',
		'export GIT_TERMINAL_PROMPT=0 GIT_LFS_SKIP_SMUDGE=1',
		'kill_tree() { for c in $(pgrep -P "$1" 2>/dev/null); do kill_tree "$c"; done; kill -TERM "$1" 2>/dev/null || true; }',
		`repo="$HOME/projects/${repoName}"`,
		'[ -d "$repo/.git" ] || exit 75',
		`git -C "$repo" fetch -q --no-tags --no-auto-gc --no-write-fetch-head origin '${head}' || exit 75`,
		`[ "$(git -C "$repo" rev-parse '${head}^{tree}')" = '${tree}' ] || exit 75`,
		'scratch="$(mktemp -d "${TMPDIR:-/tmp}/harness-land-check.XXXXXX")" || exit 75',
		'cleanup() { [ -n "${watch_pid:-}" ] && kill "$watch_pid" 2>/dev/null || true; [ -n "${check_pid:-}" ] && kill_tree "$check_pid"; cd /; git -C "$repo" worktree remove --force "$scratch/checkout" 2>/dev/null || true; rm -rf -- "$scratch" 2>/dev/null || true; git -C "$repo" worktree prune 2>/dev/null || true; }',
		'trap cleanup EXIT',
		"trap 'exit 143' TERM",
		"trap 'exit 129' HUP",
		"trap 'exit 130' INT",
		`git -C "$repo" worktree add -q --detach "$scratch/checkout" '${head}' || exit 75`,
		'cd "$scratch/checkout" || exit 75',
		'if [ -f bun.lock ] || [ -f bun.lockb ]; then bun install --frozen-lockfile --network-concurrency 1 >&2 || exit 75; elif [ -f package.json ]; then bun install --network-concurrency 1 >&2 || exit 75; fi',
		'exec 3<&0',
		`bun run check --item '${id}' --commit '${head}' --exact --json </dev/null 3<&- &`,
		'check_pid=$!',
		'if [ -p /dev/stdin ] || [ -S /dev/stdin ]; then if bun -e \'process.stdin.on("end",()=>process.exit(1));process.stdin.resume();setTimeout(()=>process.exit(0),20)\' <&3 2>/dev/null; then (while IFS= read -r _ <&3; do :; done; kill_tree "$check_pid") & watch_pid=$!; fi; fi',
		'exec 3<&-',
		'wait "$check_pid"',
		'rc=$?',
		'[ -n "${watch_pid:-}" ] && kill "$watch_pid" 2>/dev/null || true',
		'check_pid=',
		'exit "$rc"'
	].join('\n');
}

function parseReceiptJson(output: string): unknown {
	const trimmed = output.trim();
	if (!trimmed) throw new ExpectedCliError('Shared check produced no receipt output');
	try {
		return JSON.parse(trimmed);
	} catch {
		const lines = trimmed.split('\n').filter(Boolean);
		for (let i = lines.length - 1; i >= 0; i--) {
			if (lines[i].startsWith('{')) return JSON.parse(lines[i]);
		}
		throw new ExpectedCliError('Shared check produced invalid JSON receipt');
	}
}

function localTrackerNode(): string | undefined {
	try {
		const configPath =
			process.env.HARNESS_TRACKER_CONFIG ?? join(homedir(), '.config', 'harness', 'tracker.json');
		const parsed = JSON.parse(readFileSync(configPath, 'utf8')) as { node?: unknown };
		return typeof parsed.node === 'string' ? parsed.node : undefined;
	} catch {
		return undefined;
	}
}

export function repositoryName(remote: string) {
	const match =
		/^(?:git@github\.com:|https:\/\/github\.com\/|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(
			remote
		);
	if (!match) throw new ExpectedCliError('Landing needs one github.com origin');
	return match[1].toLowerCase();
}

export function assertSharedCheckScript(packageJson: string) {
	const pkg = JSON.parse(packageJson) as { scripts?: { check?: string } };
	if (pkg.scripts?.check !== 'bun scripts/shared-checks.ts')
		throw new ExpectedCliError(
			'Shared focused check entry point from tzd4cw is required before landing'
		);
}

export function extractCommandStdout(error: unknown): string {
	return error && typeof error === 'object' && 'stdout' in error && typeof error.stdout === 'string'
		? error.stdout.trim()
		: '';
}

export function isCheckTimeoutError(error: unknown, signal: AbortSignal): boolean {
	if (signal.aborted || !error || typeof error !== 'object') return false;
	const code = 'code' in error ? error.code : undefined;
	if (code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return false;
	return code === 'ETIMEDOUT' || ('killed' in error && error.killed === true);
}

export async function runCheckWithResume<
	T extends { ok: boolean; stdout: string; timedOut?: boolean }
>(run: () => Promise<T>, maxAttempts = 6): Promise<T> {
	let last = await run();
	for (let attempt = 1; !last.ok && last.timedOut && attempt < maxAttempts; attempt++) {
		last = await run();
	}
	return last;
}

export function sameCheckout(a: Checkout, b: Checkout) {
	return a.sha === b.sha && a.branch === b.branch && a.repo === b.repo;
}

export function assertPull(pr: PullSummary, checkout: Checkout, baseBranch: string) {
	if (pr.isDraft)
		throw new ExpectedCliError('PR is a draft. Mark it ready for review before landing');
	if (pr.baseRefName !== baseBranch)
		throw new ExpectedCliError(`PR must target the repository default branch ${baseBranch}`);
	if (
		pr.closingIssuesReferences.length ||
		pr.state !== 'OPEN' ||
		pr.headRefOid !== checkout.sha ||
		pr.headRefName !== checkout.branch
	)
		throw new ExpectedCliError('PR head must match the checked-out feature branch');
}
