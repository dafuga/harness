// @harness-uid u_kw7hf3onif
import { table } from './buildOutput';
import { eyeVerdictWord } from './part-tester/partEyeLines';
import type { EyeReviewer } from './part-tester/partEyeReview.types';
import type { RejudgeRow, RejudgeTotals } from './eyeRejudge.types';

const ends = { real: 'stays FAIL', 'too-strict': 'flips to PASS' } as const;

/** The verdict of one bundle in the table: the reviewer's word and what becomes of the fail. */
function verdictCell(row: RejudgeRow): string {
	if (row.outcome === 'not-reviewable') return 'not reviewable';
	const said = eyeVerdictWord({ verdict: row.outcome, mock: row.review?.mock });
	return `${said}: ${ends[row.outcome]}`;
}

/**
 * Pure: the re-judge as a table, one bundle a row: the part, its stored tier-1 rows by kind,
 * the eye review's verdict and the reason.
 */
export function rejudgeTable(rows: RejudgeRow[]): string {
	return table(
		['Part', 'Tier-1 rows', 'Eye review', 'Reason'],
		rows.map((row) => [`${row.part} (${row.name})`, row.kinds, verdictCell(row), row.reason])
	);
}

/**
 * Pure: what the bundles add up to: fails that stay, fails that flip to a pass, bundles that
 * could not be reviewed, and what was paid in this run (a kept or a fake answer costs nothing).
 */
export function rejudgeTotals(rows: RejudgeRow[]): RejudgeTotals {
	const count = (outcome: RejudgeRow['outcome']) =>
		rows.filter((row) => row.outcome === outcome).length;
	const paid = rows.flatMap(({ review }) =>
		review && !review.cached && !review.mock ? review : []
	);
	const cost = paid.reduce((sum, review) => sum + (review.costUsd ?? 0), 0);
	return {
		...{ parts: rows.length, real: count('real'), tooStrict: count('too-strict') },
		...{ notReviewable: count('not-reviewable'), paid: paid.length },
		costUsd: Math.round(cost * 1e6) / 1e6
	};
}

const one = (count: number, single: string, many: string) =>
	`${count} ${count === 1 ? single : many}`;

/** Pure: the totals in one line: stays FAIL (real), flips to PASS (too strict), not reviewable. */
export const rejudgeTotalsLine = (totals: RejudgeTotals) =>
	`${one(totals.parts, 'part', 'parts')}: ${one(totals.real, 'stays', 'stay')} FAIL (real), ${one(totals.tooStrict, 'flips', 'flip')} to PASS (too strict), ${totals.notReviewable} not reviewable.`;

/** Pure: who reviewed and what it cost; MOCK when the fake decided and no model was called. */
export function rejudgeReviewerLine(
	{ model, effort, mock }: Pick<EyeReviewer, 'model' | 'effort' | 'mock'>,
	totals: RejudgeTotals
): string {
	if (mock) return 'Reviewer: MOCK (fake reviewer, no model called).';
	const paid = `${one(totals.paid, 'review', 'reviews')} paid, USD ${totals.costUsd.toFixed(4)}`;
	return `Reviewer: ${model} ${effort}; ${paid}.`;
}
