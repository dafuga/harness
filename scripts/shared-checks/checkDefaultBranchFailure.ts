// @harness-uid u_sbz3zzk4fx
import { Database } from 'bun:sqlite';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ResourceQueueService } from '../../src/services/execution-runtimes/ResourceQueueService';
import type { CheckAttempt, ConfirmBaseFailureInput } from './checkExecution.types';
import { checkGit, inCheckWorktree } from './checkGit';
import { runCheck } from './checkInvocation';
import { installCheckChromium, installCheckDependencies } from './checkPlanning';
import type { CheckQueue } from './checkQueue';
import { hasUnsafeCheckCleanup } from './checkTimeouts';
import type {
	CandidateTree,
	CheckPlan,
	CheckResult,
	DefaultBranchCheckFailure,
	SharedCheck
} from './sharedCheck.types';
export { reportDefaultBranchOutcome } from './checkTrackerCli';

const schema = `CREATE TABLE IF NOT EXISTS default_branch_failures (
	repo TEXT NOT NULL,
	base TEXT NOT NULL,
	check_id TEXT NOT NULL,
	failure TEXT NOT NULL,
	PRIMARY KEY(repo, base, check_id)
)`;

/** Read an already-confirmed default-branch failure for this exact base revision and check. */
export function readConfirmedDefaultBranchFailure(
	home: string,
	repo: string,
	base: string,
	checkId: string
): DefaultBranchCheckFailure | undefined {
	const db = openFailureDb(home);
	try {
		const row = db
			.query<
				{ failure: string },
				[string, string, string]
			>('SELECT failure FROM default_branch_failures WHERE repo = ? AND base = ? AND check_id = ?')
			.get(repo, base, checkId);
		return row ? JSON.parse(row.failure) : undefined;
	} finally {
		db.close();
	}
}

/** Persist a confirmed default-branch failure so repeated requests do not re-run it on the same base. */
export function saveConfirmedDefaultBranchFailure(
	home: string,
	repo: string,
	failure: DefaultBranchCheckFailure
): void {
	const db = openFailureDb(home);
	try {
		db.query('INSERT OR REPLACE INTO default_branch_failures VALUES (?, ?, ?, ?)').run(
			repo,
			failure.base,
			failure.checkId,
			JSON.stringify(failure)
		);
	} finally {
		db.close();
	}
}

/**
 * Confirm whether a failed check also fails on the exact default-branch base revision.
 * Returns undefined for candidate-only failures, timeouts, or unsafe-cleanup failures.
 */
export async function confirmDefaultBranchFailure(
	input: ConfirmBaseFailureInput
): Promise<DefaultBranchCheckFailure | undefined> {
	const { queue, candidate, plan, failed, signal } = input;
	if (!failed?.check || failed.kind) return undefined;
	const check = failed.check;
	const now = input.now ?? Date.now;
	const baseTree = resolveBaseTree(candidate);
	if (candidate.commit === candidate.base || candidate.tree === baseTree)
		return persistFailure(queue.home, candidate, {
			checkId: check.id,
			baseTree,
			log: failed.log,
			now
		});
	if (queue.cached(baseTree, check.id)) return undefined;
	const prior = readConfirmedDefaultBranchFailure(
		queue.home,
		candidate.repo,
		candidate.base,
		check.id
	);
	if (prior) return prior;
	const baseCandidate = {
		repo: candidate.repo,
		base: candidate.base,
		commit: candidate.base,
		tree: baseTree
	};
	const attempt = input.runOnBase
		? await input.runOnBase(baseCandidate, check)
		: await executeCheckOnBase(baseCandidate, check, { queue, plan, signal });
	signal.throwIfAborted();
	if (attempt.status === 'passed') {
		queue.cache(baseTree, check.id);
		return undefined;
	}
	if (attempt.status === 'timeout' || hasUnsafeCheckCleanup(attempt)) return undefined;
	return persistFailure(queue.home, candidate, {
		checkId: check.id,
		baseTree,
		log: attempt.log.path,
		now
	});
}

function persistFailure(
	home: string,
	candidate: CandidateTree,
	{
		checkId,
		baseTree,
		log,
		now
	}: { checkId: string; baseTree: string; log?: string; now: () => number }
): DefaultBranchCheckFailure {
	const confirmed: DefaultBranchCheckFailure = {
		checkId,
		base: candidate.base,
		baseTree,
		log,
		confirmedAt: now()
	};
	saveConfirmedDefaultBranchFailure(home, candidate.repo, confirmed);
	return confirmed;
}

/** Attach default-branch confirmation metadata to a candidate outcome when a check failed. */
export async function finalizeCandidateOutcome(
	input: ConfirmBaseFailureInput,
	outcome: Omit<CheckResult, 'batch'>
): Promise<Omit<CheckResult, 'batch'>> {
	if (!input.failed) return outcome;
	const defaultBranchFailure = await confirmDefaultBranchFailure(input);
	return {
		...outcome,
		...(input.failed.check ? { failedCheckId: input.failed.check.id } : {}),
		...(defaultBranchFailure ? { defaultBranchFailure } : {})
	};
}

function resolveBaseTree(candidate: CandidateTree): string {
	return candidate.commit === candidate.base
		? candidate.tree
		: checkGit(candidate.repo, ['rev-parse', `${candidate.base}^{tree}`]);
}

async function executeCheckOnBase(
	baseCandidate: CandidateTree,
	check: SharedCheck,
	ctx: { queue: Pick<CheckQueue, 'home'>; plan: CheckPlan; signal: AbortSignal }
): Promise<CheckAttempt> {
	const resources = new ResourceQueueService();
	try {
		return await inCheckWorktree(baseCandidate, ctx.queue.home, async (directory) => {
			const provisionChromium = process.env.GITHUB_ACTIONS !== 'true' && Boolean(check.browser);
			const env: Record<string, string | undefined> = {
				...process.env,
				...(provisionChromium
					? { PLAYWRIGHT_BROWSERS_PATH: join(ctx.queue.home, 'playwright-browsers') }
					: {})
			};
			const snapshot = {
				candidate: baseCandidate,
				directory,
				queue: ctx.queue,
				signal: ctx.signal,
				env,
				resources,
				beforeStart: async () => {}
			};
			const setup = [
				...(existsSync(join(directory, 'bun.lock')) ? [installCheckDependencies] : []),
				...(provisionChromium ? [installCheckChromium] : []),
				...(ctx.plan.setup ?? [])
			];
			for (const step of setup) {
				const out = await runCheck(snapshot, step);
				ctx.signal.throwIfAborted();
				if (out.status !== 'passed') return out;
			}
			return await runCheck(snapshot, check);
		});
	} finally {
		resources.close();
	}
}

function openFailureDb(home: string): Database {
	const db = new Database(join(home, 'queue.sqlite'));
	db.exec('PRAGMA busy_timeout=5000');
	db.exec(schema);
	return db;
}
