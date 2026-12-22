import { phase } from '../../utils/development-tooling/buildTiming';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import { createLandGitAdapter } from './land-pull-request/landGitAdapter';
import { createLandTrackerReporter } from './land-pull-request/landTrackerReporter';
import { createLandUnitAdapter } from './land-pull-request/landUnitRunner';
import { executeSquashMerge, finalizeMerged } from './land-pull-request/landFinalize';
import { formatFailureNote, LandFailedError } from './land-pull-request/formatLandNotes';
import type {
	LandAttemptContext,
	LandDependencies,
	LandFailureDetails,
	LandPullRequestOptions,
	LandResult,
	LandStepTimings,
	PullRequestInfo,
	UnitFailureRow,
	UnitRunReceipt
} from './land-pull-request/landPullRequest.types';

export { LandFailedError };

export async function landPullRequest(
	options: LandPullRequestOptions,
	provided?: LandDependencies
): Promise<LandResult> {
	const baseCtx = await initLandContext(options, provided);
	const maxRetries = Math.max(1, options.maxRetries ?? 4);
	let previousTestedBase: string | undefined;

	for (let attempt = 1; attempt <= maxRetries; attempt++) {
		options.signal?.throwIfAborted();
		const step = await runLandAttempt({ ...baseCtx, previousTestedBase, attempt });
		if (step.kind === 'merged') return step.result;
		previousTestedBase = step.testedBase ?? previousTestedBase;
	}
	throw new ExpectedCliError(
		`Base branch moved repeatedly across ${maxRetries} attempts; retry harness land ${options.pr}.`
	);
}

async function initLandContext(options: LandPullRequestOptions, provided?: LandDependencies) {
	const deps = provided ?? defaultDependencies(options.cwd ?? process.cwd(), options.signal);
	const now = deps.now ?? (() => performance.now());
	const started = now();
	const repo = options.repo ?? (await deps.git.resolveRepo());
	const actor = await resolveAuditActor(options, deps);
	const gitCommonDir = await deps.git.gitCommonDir();
	return {
		options,
		deps,
		repo,
		gitCommonDir,
		skippedBy: options.skipTests ? actor : undefined,
		acceptedBy: options.acceptTolerances ? actor : undefined,
		started,
		now
	};
}

async function resolveAuditActor(
	options: LandPullRequestOptions,
	deps: LandDependencies
): Promise<string | undefined> {
	if (!options.skipTests && !options.acceptTolerances) return undefined;
	const explicit = options.by?.trim();
	return explicit && explicit.length > 0 ? explicit : deps.git.defaultActor();
}

function defaultDependencies(cwd: string, signal?: AbortSignal): LandDependencies {
	return {
		git: createLandGitAdapter(cwd, signal),
		units: createLandUnitAdapter(signal),
		tracker: createLandTrackerReporter()
	};
}

async function measureStep<T>(now: () => number, fn: () => Promise<T>): Promise<[T, number]> {
	const start = now();
	const value = await fn();
	return [value, Math.max(0, Math.round(now() - start))];
}

async function runLandAttempt(
	ctx: LandAttemptContext
): Promise<{ kind: 'merged'; result: LandResult } | { kind: 'retry'; testedBase?: string }> {
	const { options, deps, repo, now } = ctx;
	const [pull, prReadMs] = await measureStep(now, () => deps.git.readPull(repo, options.pr));
	assertLandablePull(pull);
	const [baseSha, fetchMs] = await measureStep(now, async () => {
		await deps.git.fetchRefs(pull.baseRefName, pull.headRefName, options.pr);
		return deps.git.remoteBranchSha(pull.baseRefName);
	});
	const worktreeStart = now();
	const worktree = await deps.git.createWorktree(pull.headRefOid);
	try {
		const { head, rebased } = await deps.git.rebase(worktree, baseSha);
		const worktreeMs = Math.max(0, Math.round(now() - worktreeStart));
		const [verified, unitsMs] = options.skipTests
			? [undefined, 0]
			: await measureStep(now, () => verifyUnits(ctx, pull, { worktree, baseSha, head }));
		const passed = Boolean(verified && !verified.toleratedUnits.length);
		if ((await deps.git.remoteBranchSha(pull.baseRefName)) !== baseSha)
			return { kind: 'retry', testedBase: passed ? baseSha : undefined };
		const [, pushMs] = rebased
			? await measureStep(now, () =>
					deps.git.pushBranch(worktree, pull.headRefName, pull.headRefOid)
				)
			: [undefined, 0];
		const [mergeSha, mergeMs] = await measureStep(now, () =>
			phase('merge', () => executeSquashMerge(deps, repo, pull.number, head))
		);
		if (!mergeSha) return { kind: 'retry', testedBase: passed ? baseSha : undefined };
		const steps: LandStepTimings = {
			prReadMs,
			fetchMs,
			worktreeMs,
			unitsMs,
			pushMs,
			mergeMs,
			finalizeMs: 0
		};
		const merged = await finalizeMerged(ctx, {
			pull,
			baseSha,
			head,
			mergeSha,
			rebased,
			receipt: verified?.receipt,
			toleratedUnits: verified?.toleratedUnits,
			steps
		});
		return { kind: 'merged', result: merged };
	} finally {
		await deps.git.removeWorktree(worktree);
	}
}

function assertLandablePull(pull: PullRequestInfo): void {
	if (pull.state !== 'OPEN') throw new ExpectedCliError(`PR #${pull.number} is ${pull.state}.`);
	if (pull.isDraft) throw new ExpectedCliError(`PR #${pull.number} is a draft.`);
	if (pull.isCrossRepository)
		throw new ExpectedCliError(`PR #${pull.number} is from a fork and cannot be rebased.`);
}

async function verifyUnits(
	ctx: LandAttemptContext,
	pull: PullRequestInfo,
	target: { worktree: string; baseSha: string; head: string }
): Promise<{ receipt: UnitRunReceipt; toleratedUnits: string[] }> {
	const testBase = await resolveTestBase(ctx, pull.baseRefName, target);
	const expectedTree = await ctx.deps.git.treeSha(target.worktree, target.head);
	const receipt = await phase('units', () =>
		ctx.deps.units.runUnits({
			worktree: target.worktree,
			commit: target.head,
			base: testBase,
			against: target.baseSha,
			targets: ctx.options.targets,
			full: ctx.options.full,
			share: ctx.options.share
		})
	);
	if (receipt.head !== target.head || (receipt.tree && receipt.tree !== expectedTree))
		throw new ExpectedCliError('Unit test receipt does not match the checked PR commit.');
	if (receipt.passed) return { receipt, toleratedUnits: [] };
	const failing = blockingRows(receipt);
	if (ctx.options.acceptTolerances && failing.length > 0 && failing.every(isVisualToleranceRow)) {
		return { receipt, toleratedUnits: failing.map((row) => row.id) };
	}
	const diffBase = testBase ?? target.baseSha;
	const diff = await ctx.deps.git.diffSummary(target.worktree, diffBase, target.head);
	const note = formatFailureNote({
		repo: ctx.repo,
		pr: pull.number,
		headSha: target.head,
		diffBase,
		receipt,
		failing,
		diff
	});
	if (ctx.options.item) await ctx.deps.tracker.postNote(ctx.options.item, note);
	const details: LandFailureDetails = {
		status: 'failed',
		repo: ctx.repo,
		pr: pull.number,
		headSha: target.head,
		failedUnits: failing,
		total: receipt.total,
		elapsedMs: receipt.elapsedMs
	};
	throw new LandFailedError(note, details);
}

/** The gate names what this change made worse. Without one every failed unit blocks. */
export function blockingRows(receipt: UnitRunReceipt): UnitFailureRow[] {
	if (!receipt.gate) return receipt.rows.filter((row) => row.error);
	const rows = new Map(receipt.rows.map((row) => [row.id, row]));
	return receipt.gate.blocking.map(({ id, reason, match, baseMatch }) => {
		const row = rows.get(id) ?? { id, elapsedMs: 0, match };
		const before = baseMatch === undefined ? '' : ` (main ${baseMatch.toFixed(2)}%)`;
		return { ...row, error: reason + before };
	});
}

export function isVisualToleranceRow(row: UnitFailureRow): boolean {
	return (
		typeof row.match === 'number' || row.designPassed === false || /^(component|page)-/.test(row.id)
	);
}

async function resolveTestBase(
	ctx: LandAttemptContext,
	baseBranch: string,
	target: { worktree: string; baseSha: string; head: string }
): Promise<string | undefined> {
	if (ctx.options.full) return undefined;
	if (ctx.options.prDiff) return target.baseSha;
	const candidates = [
		ctx.previousTestedBase,
		ctx.deps.units.readBranchLastTested(ctx.gitCommonDir, baseBranch)
	];
	for (const candidate of candidates) {
		if (candidate && (await ctx.deps.git.isAncestor(candidate, target.head, target.worktree))) {
			return candidate;
		}
	}
	return target.baseSha;
}
