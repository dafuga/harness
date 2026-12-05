// @harness-uid u_kw7hf3onif
import { turnsSpent } from '../buildRetry';
import type { BuildPart } from '../buildTask.types';
import { passed } from '../buildTaskWaves';
import type { PageReceipt, PageRow, PageSource, PartCounts, PartResult } from './pageStatus.types';

/** Best first: a part counts once, by the best any receipt on origin left it. */
const ranked: PartResult[] = ['pass', 'reused', 'fail', 'unbuilt'];
/** Failures that say nothing of the coder's work. */
const notTheCoder = new Set(['infra', 'auth', 'spawn', 'budget', 'differs']);

/** Pure: how one receipt left one part. */
export function partResult(part: BuildPart): PartResult {
	const tested = passed(part, 'tester');
	if (part.reused || (tested && part.registry?.state === 'reuse')) return 'reused';
	if (tested) return 'pass';
	const failed = part.stages.filter((row) => row.result === 'fail').at(-1);
	const judged = failed && !notTheCoder.has(failed.cause ?? '') && turnsSpent(part) > 0;
	return judged ? 'fail' : 'unbuilt';
}

function countParts(names: string[], receipts: PageReceipt[]): PartCounts {
	const counts = { total: names.length, pass: 0, fail: 0, reused: 0, unbuilt: 0 };
	const parts = receipts.flatMap((receipt) => receipt.parts);
	for (const name of names) {
		const results = parts.filter((part) => part.name === name).map(partResult);
		counts[ranked.find((result) => results.includes(result)) ?? 'unbuilt'] += 1;
	}
	return counts;
}

/** Pure: why an approved page is not assembled yet, or undefined when it is. */
function missing(counts: PartCounts, receipts: PageReceipt[]) {
	const open = counts.fail + counts.unbuilt;
	if (open) return `${open} of ${counts.total} parts are neither passed nor reused`;
	const judged = receipts.filter((receipt) =>
		receipt.parts.some((part) => part.kind === 'page' && partResult(part) === 'pass')
	);
	if (!judged.length) return 'the page itself has not passed';
	if (!judged.some((receipt) => receipt.merged))
		return 'the page passed but is not merged on origin main';
	return undefined;
}

function standing(source: PageSource, counts: PartCounts | undefined, current: PageReceipt[]) {
	if (!source.designApproved)
		return { state: 'awaiting design' as const, reason: 'the design is not approved' };
	if (!counts || source.refusal)
		return { state: 'awaiting plan' as const, reason: source.refusal ?? 'no plan is published' };
	const reason = missing(counts, current);
	return reason ? { state: 'not assembled' as const, reason } : { state: 'assembled' as const };
}

/** Pure: one page's line, from what the checkout holds of it and every receipt on origin. */
export function pageRow(source: PageSource, receipts: PageReceipt[]): PageRow {
	const planned = receipts.filter((receipt) => receipt.name === source.name && receipt.plan);
	const current = planned.filter((receipt) => receipt.plan === source.plan?.folder);
	const counts = source.plan ? countParts(source.plan.parts, current) : undefined;
	const stand = standing(source, counts, current);
	const approvedPlan = stand.state === 'assembled' || stand.state === 'not assembled';
	return {
		name: source.name,
		design: source.designApproved ? 'approved' : 'awaiting',
		plan: approvedPlan ? 'approved' : 'awaiting',
		...stand,
		...(counts ? { parts: counts } : {}),
		otherPlanReceipts: planned.length - current.length
	};
}

/** Pure: the map's measure, over the pages as listed. */
export function pageMeasure(pages: PageRow[]) {
	const count = (state: PageRow['state']) => pages.filter((page) => page.state === state).length;
	return {
		assembled: count('assembled'),
		approved: count('assembled') + count('not assembled'),
		awaitingDesign: count('awaiting design'),
		awaitingPlan: count('awaiting plan')
	};
}
