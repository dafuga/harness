import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { BaseMovedError } from './landGitAdapter';
import { formatSuccessNote } from './formatLandNotes';
import type {
	LandAttemptContext,
	LandDependencies,
	LandResult,
	LandStepTimings,
	PullRequestInfo,
	UnitRunReceipt
} from './landPullRequest.types';

export async function executeSquashMerge(
	deps: LandDependencies,
	repo: string,
	pr: number,
	head: string
): Promise<string | undefined> {
	try {
		await deps.git.mergePull(repo, pr, head);
	} catch (error) {
		if (error instanceof BaseMovedError) return undefined;
		throw error;
	}
	for (let poll = 0; poll < 2; poll++) {
		const confirmed = await deps.git.readPull(repo, pr);
		if (confirmed.state === 'MERGED' && confirmed.mergeCommit?.oid)
			return confirmed.mergeCommit.oid;
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	throw new ExpectedCliError(`PR #${pr} merge could not be confirmed on GitHub.`);
}

function unitCounts(receipt: UnitRunReceipt | undefined) {
	if (!receipt) return { testsRun: 0, testsTotal: 0, testsCached: 0, knownFailures: 0 };
	return {
		testsRun: receipt.rows.length,
		testsTotal: receipt.total,
		testsCached: receipt.cached,
		knownFailures: receipt.gate?.known.length ?? 0
	};
}

function buildLandSummary(
	ctx: LandAttemptContext,
	data: {
		pull: PullRequestInfo;
		baseSha: string;
		head: string;
		mergeSha: string;
		rebased: boolean;
		receipt?: UnitRunReceipt;
		toleratedUnits: string[];
		steps?: LandStepTimings;
		historyUpdated: boolean;
	}
): Omit<LandResult, 'note'> {
	const acceptedTolerances = Boolean(
		ctx.options.acceptTolerances && data.toleratedUnits.length > 0
	);
	return {
		status: 'merged',
		repo: ctx.repo,
		pr: data.pull.number,
		item: ctx.options.item,
		baseBranch: data.pull.baseRefName,
		baseSha: data.baseSha,
		headSha: data.head,
		mergeSha: data.mergeSha,
		rebased: data.rebased,
		skippedTests: Boolean(ctx.options.skipTests),
		skippedBy: ctx.skippedBy,
		acceptedTolerances,
		acceptedBy: ctx.options.acceptTolerances ? ctx.acceptedBy : undefined,
		toleratedUnits: data.toleratedUnits,
		...unitCounts(data.receipt),
		elapsedMs: ctx.now() - ctx.started,
		steps: data.steps,
		attempts: ctx.attempt,
		historyUpdated: data.historyUpdated
	};
}

export async function finalizeMerged(
	ctx: LandAttemptContext,
	data: {
		pull: PullRequestInfo;
		baseSha: string;
		head: string;
		mergeSha: string;
		rebased: boolean;
		receipt?: UnitRunReceipt;
		toleratedUnits?: string[];
		steps?: LandStepTimings;
	}
): Promise<LandResult> {
	const finalizeStart = ctx.now();
	const toleratedUnits = data.toleratedUnits ?? [];
	const historyUpdated = !ctx.options.skipTests && toleratedUnits.length === 0;
	if (historyUpdated)
		ctx.deps.units.recordBranchLastTested(ctx.gitCommonDir, data.pull.baseRefName, data.mergeSha);
	const steps = data.steps
		? { ...data.steps, finalizeMs: Math.max(0, Math.round(ctx.now() - finalizeStart)) }
		: undefined;
	const summary = buildLandSummary(ctx, { ...data, toleratedUnits, steps, historyUpdated });
	const note = formatSuccessNote(summary);
	if (ctx.options.item) await ctx.deps.tracker.postNote(ctx.options.item, note);
	if (steps) steps.finalizeMs = Math.max(0, Math.round(ctx.now() - finalizeStart));
	return { ...summary, note };
}
