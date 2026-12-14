// @harness-uid u_r7qgepnoax
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { factoryCheckId } from '../../../../scripts/shared-checks/checkTestFactory';
import { remoteCancelScript, remoteCheckScript } from './trackerLandingRemoteScript';
import type { RemoteCheckTarget } from './trackerLandingRemote.types';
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

const passedFactoryReceipt = z.object({
	passed: z.literal(true),
	revision: z.object({ base: oid, head: oid, tree: oid }),
	results: z
		.array(
			z.object({
				factory: z.string().min(1),
				mode: z.enum(['mock', 'live']),
				passed: z.literal(true),
				paidCalls: z.int().nonnegative()
			})
		)
		.min(1)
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
	return {
		mode: receipt.mode,
		checkCount: receipt.checks.length,
		tree: receipt.tree,
		factoryChecks: receipt.checks.map(({ id }) => id).filter((id) => id.startsWith('test-factory:'))
	};
}

export function verifyFactoryCheckReceipt(
	output: string,
	{ base, head, tree }: { base: string; head: string; tree: string }
): string[] {
	const parsed = passedFactoryReceipt.safeParse(parseReceiptJson(output, 'TestFactory receipt'));
	if (!parsed.success)
		throw new ExpectedCliError('TestFactory receipt has no complete passing results');
	const { revision, results } = parsed.data;
	if (revision.base !== base || revision.head !== head || revision.tree !== tree)
		throw new ExpectedCliError('TestFactory receipt did not verify the exact landing tree');
	if (results.some(({ mode, paidCalls }) => mode === 'mock' && paidCalls !== 0))
		throw new ExpectedCliError('TestFactory receipt reported paid calls in mock mode');
	return results.map(({ factory, mode }) => factoryCheckId(factory, mode));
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

export function remoteCheckInvocation(host: string, target: RemoteCheckTarget) {
	return sshInvocation(host, target, remoteCheckScript);
}

/** Stops a check this session owns. A dropped connection alone never does. */
export function remoteCancelInvocation(host: string, target: RemoteCheckTarget) {
	return sshInvocation(host, target, remoteCancelScript);
}

function isRoutable(host: string, target: RemoteCheckTarget): boolean {
	return (
		safeHost.test(host) &&
		safeItem.test(target.id) &&
		safeName.test(target.repoName) &&
		safeItem.test(target.session ?? 'none') &&
		[target.head, target.tree, target.base ?? target.head].every(
			(value) => oid.safeParse(value).success
		)
	);
}

function sshInvocation(
	host: string,
	target: RemoteCheckTarget,
	script: (target: RemoteCheckTarget) => string
): { bin: string; args: string[] } {
	if (!isRoutable(host, target))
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
		script(target)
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

function parseReceiptJson(output: string, label = 'Shared check receipt'): unknown {
	const trimmed = output.trim();
	if (!trimmed) throw new ExpectedCliError(`${label} is missing`);
	try {
		return JSON.parse(trimmed);
	} catch {
		const lines = trimmed.split('\n').filter(Boolean);
		for (let i = lines.length - 1; i >= 0; i--) {
			if (lines[i].startsWith('{')) return JSON.parse(lines[i]);
		}
		throw new ExpectedCliError(`${label} contains invalid JSON`);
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
