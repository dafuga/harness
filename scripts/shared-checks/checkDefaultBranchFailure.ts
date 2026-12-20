// @harness-uid u_sbz3zzk4fx
import type { Database } from 'bun:sqlite';
import { openCheckSqlite } from './checkSqlite';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ResourceQueueService } from '../../src/services/execution-runtimes/ResourceQueueService';
import type { CheckAttempt, ConfirmBaseFailureInput } from './checkExecution.types';
import { checkKey } from './checkCache';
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
	failure: DefaultBranchCheckFailure,
	cacheKey = failure.checkId
): void {
	const db = openFailureDb(home);
	try {
		db.query('INSERT OR REPLACE INTO default_branch_failures VALUES (?, ?, ?, ?)').run(
			repo,
			failure.base,
			cacheKey,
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
	const baseTree = resolveBaseTree(candidate);
	const key = 'base:v2:' + checkKey(check);
	const confirm = (log?: string) => {
		const failure = {
			checkId: check.id,
			base: candidate.base,
			baseTree,
			log,
			confirmedAt: (input.now ?? Date.now)()
		};
		saveConfirmedDefaultBranchFailure(queue.home, candidate.repo, failure, key);
		return failure;
	};
	if (candidate.commit === candidate.base || candidate.tree === baseTree)
		return confirm(failed.log);
	if (queue.cached(baseTree, key)) return undefined;
	if (!hasBaseInputs(candidate.repo, baseTree, check)) return undefined;
	const prior = readConfirmedDefaultBranchFailure(queue.home, candidate.repo, candidate.base, key);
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
	if (!attempt) return undefined;
	if (attempt.status === 'passed') {
		queue.cache(baseTree, key);
		return undefined;
	}
	if (attempt.status === 'timeout' || hasUnsafeCheckCleanup(attempt)) return undefined;
	return confirm(attempt.log.path);
}

// Require the complete original target set. A subset would be a different check.
function hasBaseInputs(repo: string, tree: string, check: SharedCheck) {
	const { id, command, cwd = '.' } = check;
	let paths: string[];
	if (id.startsWith('static:types:')) paths = command.slice(1).map((file) => join(cwd, file));
	else if (id.startsWith('static:lint:'))
		paths = command.slice(command.indexOf('--') + 1).map((file) => join(cwd, file));
	else if (/\.(test|spec)\.[cm]?[jt]sx?$/.test(id)) paths = [id];
	else return true;
	if (!paths.length) return false;
	const names = checkGit(repo, [
		'--literal-pathspecs',
		'ls-tree',
		'-rz',
		'--name-only',
		tree,
		'--',
		...paths
	]);
	const tracked = new Set(names.split('\0'));
	return paths.every((path) => tracked.has(path));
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
): Promise<CheckAttempt | undefined> {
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
				if (out.status !== 'passed') return undefined;
			}
			return await runCheck(snapshot, check);
		});
	} finally {
		resources.close();
	}
}

function openFailureDb(home: string): Database {
	const db = openCheckSqlite(join(home, 'queue.sqlite'));
	db.exec('PRAGMA busy_timeout=5000');
	db.exec(schema);
	return db;
}
