// @harness-uid u_lj37qwbibc
// @harness-uid u_mp915merge
import { checkReceiptGate } from './checkReceiptGate';
import { pickMergeMode, verifyFocusedReceipt } from './checkMergeStrategy';
import type {
	FailureItemInput,
	MergePartsDeps,
	MergePartsOptions,
	MergePartsOutcome,
	PullRequestInfo,
	RebaseResult
} from './mergeParts.types';

export async function mergePartPr(
	options: MergePartsOptions,
	deps: MergePartsDeps
): Promise<MergePartsOutcome> {
	const target = options.target ?? 'main';
	const pr = await deps.readPr(options.pr);
	const prProblem = validatePrTarget(pr, target);
	if (prProblem) return refuse(deps, { pr, target, gate: 'pr', reason: prProblem });

	const host = await deps.readJudgingHost();
	const rawReceipt = await deps.readReceipt(options.item, options.receiptRef);
	const receiptGate = checkReceiptGate(rawReceipt, host, options.item);
	if (!receiptGate.ok) {
		return refuse(deps, {
			pr,
			target,
			gate: 'receipt',
			reason: receiptGate.reason ?? 'Receipt gate failed.'
		});
	}

	// Check regression loop notes on original PR commits BEFORE rebasing creates new SHAs.
	const hasLoopNotes = await deps.hasRegressionLoopNotes(pr, target);
	const rebased = await deps.rebaseOntoTarget(pr, target, options.dryRun);
	if (!rebased.ok || !rebased.head || !rebased.base || !rebased.tree) {
		return refuse(deps, { pr, target, gate: 'rebase', reason: rebased.reason ?? 'Rebase failed.' });
	}

	return verifyAndMerge({
		options,
		deps,
		pr,
		target,
		rebased,
		partTests: receiptGate.partTests,
		hasLoopNotes
	});
}

async function verifyAndMerge(ctx: {
	options: MergePartsOptions;
	deps: MergePartsDeps;
	pr: PullRequestInfo;
	target: string;
	rebased: RebaseResult;
	partTests: string[];
	hasLoopNotes: boolean;
}): Promise<MergePartsOutcome> {
	const { options, deps, pr, target, rebased, partTests, hasLoopNotes } = ctx;
	const head = rebased.head!;
	const base = rebased.base!;
	const tree = rebased.tree!;
	const focused = await deps.runFocusedChecks(options.item, head);
	if (!focused.ok) {
		return refuse(deps, {
			pr,
			target,
			gate: 'focused-tests',
			reason: focused.reason ?? 'Focused check failed.'
		});
	}
	const verified = verifyFocusedReceipt(focused.output, { head, base, tree });
	if (!verified.ok) {
		return refuse(deps, {
			pr,
			target,
			gate: 'focused-tests',
			reason: verified.reason ?? 'Invalid check receipt.'
		});
	}
	const rules = await deps.runRulesCheck({
		head,
		changedFiles: rebased.changedFiles ?? [],
		partTests
	});
	if (!rules.ok) {
		return refuse(deps, {
			pr,
			target,
			gate: 'rules',
			reason: rules.reason ?? 'Rules check failed.'
		});
	}
	const mode = pickMergeMode(pr, hasLoopNotes);
	if (options.dryRun) return { status: 'dry-run-pass', pr: pr.number, target, mode, head };
	await deps.mergePr(pr.number, mode, head);
	return { status: 'merged', pr: pr.number, target, mode, head };
}

function validatePrTarget(pr: PullRequestInfo, target: string): string | undefined {
	if (pr.state !== 'OPEN') return `PR #${pr.number} is ${pr.state}, expected OPEN.`;
	if (pr.isDraft) return `PR #${pr.number} is a draft PR.`;
	if (pr.isCrossRepository)
		return `PR #${pr.number} is from a fork; refusing cross-repository merge.`;
	if (pr.baseRefName !== target) {
		return `PR #${pr.number} targets "${pr.baseRefName}", expected "${target}".`;
	}
	return undefined;
}

async function refuse(deps: MergePartsDeps, input: FailureItemInput): Promise<MergePartsOutcome> {
	const trackerItem = await deps.openFailureItem(input);
	return {
		status: 'refused',
		pr: input.pr.number,
		target: input.target,
		gate: input.gate,
		reason: input.reason,
		trackerItem
	};
}
