import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { BaseMovedError } from './landGitAdapter';
import { formatSuccessNote } from './formatLandNotes';
import type {
	LandAttemptContext,
	LandDependencies,
	LandResult,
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
	}
): Promise<LandResult> {
	const toleratedUnits = data.toleratedUnits ?? [];
	const historyUpdated = !ctx.options.skipTests && toleratedUnits.length === 0;
	if (historyUpdated) {
		ctx.deps.units.recordBranchLastTested(ctx.gitCommonDir, data.pull.baseRefName, data.mergeSha);
	}
	const summary: Omit<LandResult, 'note'> = {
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
		acceptedTolerances: Boolean(ctx.options.acceptTolerances && toleratedUnits.length > 0),
		acceptedBy: ctx.options.acceptTolerances ? ctx.acceptedBy : undefined,
		toleratedUnits,
		testsRun: data.receipt ? data.receipt.rows.length : 0,
		testsTotal: data.receipt ? data.receipt.total : 0,
		testsCached: data.receipt ? data.receipt.cached : 0,
		elapsedMs: ctx.now() - ctx.started,
		attempts: ctx.attempt,
		historyUpdated
	};
	const note = formatSuccessNote(summary);
	if (ctx.options.item) await ctx.deps.tracker.postNote(ctx.options.item, note);
	return { ...summary, note };
}
