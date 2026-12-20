// @harness-uid u_sbz3zzk4fx
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ExpectedCliError } from '../../src/core/errors';
import { checkGit } from './checkGit';
import type {
	CheckHousekeepingDependencies,
	CheckRequest,
	CheckResult,
	CheckWorkerDependencies
} from './sharedCheck.types';

/** Forward confirmed default-branch failures, receipts and passing check proofs to Tracker hooks. */
export async function reportDefaultBranchOutcome(
	request: CheckRequest,
	result: CheckResult,
	deps: Pick<
		CheckWorkerDependencies,
		'recordReceipt' | 'escalateDefaultBranchFailure' | 'recordDefaultBranchFix'
	>
): Promise<void> {
	if (
		result.status === 'passed' &&
		!result.parts &&
		(result.mode === 'focused' || result.mode === 'release') &&
		result.base &&
		result.tree &&
		result.checks.length > 0
	) {
		await deps.recordReceipt?.(request, result).catch(() => {});
	}
	if (result.status === 'failed' && result.defaultBranchFailure) {
		await deps.escalateDefaultBranchFailure?.(request, result).catch(() => {});
		return;
	}
	if (result.status === 'passed' && result.base && result.checks.length > 0)
		await deps.recordDefaultBranchFix?.(request, result).catch(() => {});
}

export function trackerDefaultDeps(
	home: string,
	housekeeping: (deps: CheckHousekeepingDependencies) => () => Promise<'orphaned' | undefined>
) {
	return {
		alert: trackerAlert,
		note: trackerNote,
		recordReceipt: trackerRecordReceipt,
		escalateDefaultBranchFailure: trackerEscalateDefaultBranchFailure,
		recordDefaultBranchFix: trackerRecordDefaultBranchFix,
		housekeeping: (item?: string) => housekeeping({ home, item, alert: trackerAlert })
	};
}

export async function trackerNote(item: string, text: string): Promise<void> {
	await runTrackerCli(['note', item, text]);
}

export async function trackerAlert(item: string, text: string): Promise<void> {
	await runTrackerCli(['alert', item, text]);
}

export async function trackerEscalateDefaultBranchFailure(
	request: CheckRequest,
	result: CheckResult
): Promise<void> {
	const failure = result.defaultBranchFailure;
	if (!failure) return;
	const repo = githubSlug(request.repo) ?? request.repo;
	await postTrackerLocal('/default-branch-failures/escalate', {
		repo,
		checkId: failure.checkId,
		base: failure.base,
		baseTree: failure.baseTree,
		requestId: request.id,
		itemId: request.item,
		pr: request.pr,
		owner: request.owner,
		log: failure.log,
		confirmedAt: failure.confirmedAt
	});
}

export async function trackerRecordDefaultBranchFix(
	request: CheckRequest,
	result: CheckResult
): Promise<void> {
	if (!result.base || !result.checks.length) return;
	const repo = githubSlug(request.repo) ?? request.repo;
	await postTrackerLocal('/default-branch-failures/proof', {
		repo,
		base: result.base,
		requestId: request.id,
		checks: result.checks.map(({ id, source }) => ({ id, source }))
	});
}

async function postTrackerLocal(path: string, body: Record<string, unknown>): Promise<void> {
	const base = process.env.TRACKER_LOCAL_API_URL ?? 'http://127.0.0.1:7700';
	const response = await fetch(`${base}${path}`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', 'x-tracker-as': 'shared-checks' },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(5_000)
	});
	if (!response.ok) throw new ExpectedCliError(`Tracker API ${path} exited ${response.status}.`);
}

export async function trackerRecordReceipt(
	request: CheckRequest,
	result: Pick<CheckResult, 'base' | 'tree' | 'testedCommit' | 'mode' | 'checks'>
): Promise<void> {
	if (!result.base || !result.tree || (result.mode !== 'focused' && result.mode !== 'release'))
		return;
	const slug = githubSlug(request.repo);
	if (!slug) return;
	await runTrackerCli([
		'land',
		'--record-receipt',
		slug,
		result.base,
		result.tree,
		result.testedCommit ?? request.commit,
		result.mode,
		String(result.checks.length),
		request.id
	]);
}

function githubSlug(repo: string): string | undefined {
	try {
		const remote = checkGit(repo, ['remote', 'get-url', 'origin']);
		const match =
			/^(?:git@github\.com:|https:\/\/github\.com\/|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(
				remote
			);
		return match?.[1].toLowerCase();
	} catch {
		return undefined;
	}
}

async function runTrackerCli(args: string[]): Promise<void> {
	const local = join(homedir(), '.local', 'bin', 'tracker');
	const child = Bun.spawn([existsSync(local) ? local : 'tracker', ...args], {
		stdin: 'ignore',
		stdout: 'ignore',
		stderr: 'ignore'
	});
	const timeout = setTimeout(() => child.kill(), 10_000);
	try {
		if ((await child.exited) !== 0) throw new ExpectedCliError('Tracker CLI command failed.');
	} finally {
		clearTimeout(timeout);
	}
}
