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
	PullRequestInfo,
	UnitRunReceipt
} from './land-pull-request/landPullRequest.types';

export { LandFailedError };

export async function landPullRequest(
	options: LandPullRequestOptions,
	provided?: LandDependencies
): Promise<LandResult> {
	const deps = provided ?? defaultDependencies(options.cwd ?? process.cwd(), options.signal);
	const now = deps.now ?? (() => performance.now());
	const started = now();
	const repo = options.repo ?? (await deps.git.resolveRepo());
	const maxRetries = Math.max(1, options.maxRetries ?? 4);
	const skippedBy = await resolveSkippedBy(options, deps);
	const gitCommonDir = await deps.git.gitCommonDir();
	let previousTestedBase: string | undefined;

	for (let attempt = 1; attempt <= maxRetries; attempt++) {
		options.signal?.throwIfAborted();
		const step = await runLandAttempt({
			options,
			deps,
			repo,
			gitCommonDir,
			skippedBy,
			previousTestedBase,
			attempt,
			started,
			now
		});
		if (step.kind === 'merged') return step.result;
		previousTestedBase = step.testedBase ?? previousTestedBase;
	}
	throw new ExpectedCliError(
		`Base branch moved repeatedly across ${maxRetries} attempts; retry harness land ${options.pr}.`
	);
}

async function resolveSkippedBy(
	options: LandPullRequestOptions,
	deps: LandDependencies
): Promise<string | undefined> {
	if (!options.skipTests) return undefined;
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

async function runLandAttempt(
	ctx: LandAttemptContext
): Promise<{ kind: 'merged'; result: LandResult } | { kind: 'retry'; testedBase?: string }> {
	const { options, deps, repo } = ctx;
	const pull = await deps.git.readPull(repo, options.pr);
	assertLandablePull(pull);
	await deps.git.fetchRefs(pull.baseRefName, pull.headRefName, options.pr);
	const baseSha = await deps.git.remoteBranchSha(pull.baseRefName);
	const worktree = await deps.git.createWorktree(pull.headRefOid);
	try {
		const { head, rebased } = await deps.git.rebase(worktree, baseSha);
		const receipt = options.skipTests
			? undefined
			: await verifyUnits(ctx, pull, { worktree, baseSha, head });
		if ((await deps.git.remoteBranchSha(pull.baseRefName)) !== baseSha) {
			return { kind: 'retry', testedBase: receipt?.passed ? baseSha : undefined };
		}
		if (rebased) await deps.git.pushBranch(worktree, pull.headRefName, pull.headRefOid);
		const mergeSha = await executeSquashMerge(deps, repo, pull.number, head);
		if (!mergeSha) return { kind: 'retry', testedBase: receipt?.passed ? baseSha : undefined };
		return {
			kind: 'merged',
			result: await finalizeMerged(ctx, { pull, baseSha, head, mergeSha, rebased, receipt })
		};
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
): Promise<UnitRunReceipt> {
	const testBase = await resolveTestBase(ctx, pull.baseRefName, target);
	const expectedTree = await ctx.deps.git.treeSha(target.worktree, target.head);
	const receipt = await ctx.deps.units.runUnits({
		worktree: target.worktree,
		commit: target.head,
		base: testBase,
		full: ctx.options.full,
		share: ctx.options.share
	});
	if (receipt.head !== target.head || (receipt.tree && receipt.tree !== expectedTree))
		throw new ExpectedCliError('Unit test receipt does not match the checked PR commit.');
	if (receipt.passed) return receipt;
	const diffBase = testBase ?? target.baseSha;
	const diff = await ctx.deps.git.diffSummary(target.worktree, diffBase, target.head);
	const note = formatFailureNote({
		repo: ctx.repo,
		pr: pull.number,
		headSha: target.head,
		diffBase,
		receipt,
		diff
	});
	if (ctx.options.item) await ctx.deps.tracker.postNote(ctx.options.item, note);
	const details: LandFailureDetails = {
		status: 'failed',
		repo: ctx.repo,
		pr: pull.number,
		headSha: target.head,
		failedUnits: receipt.rows.filter((row) => row.error),
		total: receipt.total,
		elapsedMs: receipt.elapsedMs
	};
	throw new LandFailedError(note, details);
}

async function resolveTestBase(
	ctx: LandAttemptContext,
	baseBranch: string,
	target: { worktree: string; baseSha: string; head: string }
): Promise<string | undefined> {
	if (ctx.options.full) return undefined;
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
