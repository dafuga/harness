import { checkReceiptGate } from './checkReceiptGate';
import { pickMergeMode, verifyFocusedReceipt } from './checkMergeStrategy';
import type {
	MergeGateName,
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
	if (prProblem) return refuse(deps, pr, target, 'pr', prProblem);

	const host = await deps.readJudgingHost();
	const receiptGate = checkReceiptGate(
		await deps.readReceipt(options.item, options.receiptRef),
		host
	);
	if (!receiptGate.ok) {
		return refuse(deps, pr, target, 'receipt', receiptGate.reason ?? 'Receipt gate failed.');
	}

	const rebased = await deps.rebaseOntoTarget(pr, target);
	if (!rebased.ok || !rebased.head || !rebased.base || !rebased.tree) {
		return refuse(deps, pr, target, 'rebase', rebased.reason ?? 'Rebase onto target failed.');
	}

	return verifyAndMerge({ options, deps, pr, target, rebased, partTests: receiptGate.partTests });
}

async function verifyAndMerge(ctx: {
	options: MergePartsOptions;
	deps: MergePartsDeps;
	pr: PullRequestInfo;
	target: string;
	rebased: RebaseResult;
	partTests: string[];
}): Promise<MergePartsOutcome> {
	const { options, deps, pr, target, rebased, partTests } = ctx;
	const head = rebased.head!;
	const base = rebased.base!;
	const tree = rebased.tree!;
	const focused = await deps.runFocusedChecks(options.item, head);
	if (!focused.ok) {
		return refuse(deps, pr, target, 'focused-tests', focused.reason ?? 'Focused check failed.');
	}
	const verified = verifyFocusedReceipt(focused.output, { head, base, tree });
	if (!verified.ok) {
		return refuse(deps, pr, target, 'focused-tests', verified.reason ?? 'Invalid check receipt.');
	}
	const rules = await deps.runRulesCheck(rebased.changedFiles ?? [], partTests);
	if (!rules.ok) {
		return refuse(deps, pr, target, 'rules', rules.reason ?? 'Rules check failed.');
	}
	const mode = pickMergeMode(pr, await deps.hasRegressionLoopNotes(base, head));
	if (options.dryRun) return { status: 'dry-run-pass', pr: pr.number, target, mode, head };
	await deps.mergePr(pr.number, mode, head);
	return { status: 'merged', pr: pr.number, target, mode, head };
}

function validatePrTarget(pr: PullRequestInfo, target: string): string | undefined {
	if (pr.state !== 'OPEN') return `PR #${pr.number} is ${pr.state}, expected OPEN.`;
	if (pr.baseRefName !== target) {
		return `PR #${pr.number} targets "${pr.baseRefName}", expected "${target}".`;
	}
	return undefined;
}

async function refuse(
	deps: MergePartsDeps,
	pr: PullRequestInfo,
	target: string,
	gate: MergeGateName,
	reason: string
): Promise<MergePartsOutcome> {
	const trackerItem = await deps.openFailureItem({ pr, gate, reason, target });
	return { status: 'refused', pr: pr.number, target, gate, reason, trackerItem };
}
