// @harness-uid u_kw7hf3onif
import type { EyeBy, EyeReview } from './partEyeReview.types';
import type { PartReport, RowFailure } from './partTester.types';

const words = { real: 'REAL', 'too-strict': 'TOO STRICT' } as const;

/**
 * Pure: the reviewer's verdict in capitals, led by MOCK when the fake decided. On a look at a
 * part tier 1 passed, "too strict" has no row to excuse: it says the part looks right.
 */
export const eyeVerdictWord = ({
	verdict,
	mock,
	look
}: Pick<EyeReview, 'verdict' | 'mock' | 'look'>) =>
	`${mock ? 'MOCK ' : ''}${look === 'pass' && verdict === 'too-strict' ? 'LOOKS RIGHT' : words[verdict]}`;

/**
 * Pure: who decided: the model and its effort, a covered slot, phone pictures and a kept answer
 * said so, or the fake.
 */
function coveredWords(slot?: string, slots?: string[]): string {
	if (slots?.length) return `, ${slots.join(', ')} slots covered`;
	return slot ? `, ${slot} slot covered` : '';
}

export const eyeByWords = ({
	model,
	effort,
	mock,
	cached,
	rows,
	slot,
	slots,
	phone
}: Omit<EyeBy, 'key'>) =>
	mock
		? 'fake reviewer, no model called'
		: `${model} ${effort}${rows ? ', shown the rows' : ''}${coveredWords(slot, slots)}${phone ? ', phone pictures' : ''}${cached ? ', kept answer' : ''}`;

/** Pure: the one line of an eye review: verdict, who decided and the reason to act on. */
export const eyeReviewLine = (review: EyeReview) =>
	`eye review ${eyeVerdictWord(review)} (${eyeByWords(review)}): ${review.reason}`;

/**
 * Pure: the note of a tier-1 row the eye review tolerated, as the worker and the receipt read
 * it. `passed` says the whole part passed by it; a row tolerated beside real ones did not.
 */
export const toleratedNote = (row: RowFailure, passed: boolean) =>
	`${passed ? 'PASS, ' : ''}tolerated by eye review: ${row.row} [${row.check} ${row.viewport}] expected: ${row.expected}; seen: ${row.seen}`;

/** How the note of a review that did not run starts: re-judges find and drop it by this. */
export const eyeNotRunStart = 'eye review did not run: ';

/** The first line of an error, cut short: how a note says why a review did not run. */
export const firstLine = (error: unknown) =>
	(error instanceof Error ? error.message : String(error)).split('\n')[0].slice(0, 300);

/** How the note of a look at a pass that did not run starts. */
export const eyePassNotRunStart = 'eye pass look did not run: ';

/** Pure: the note of a look that did not run: the part stays as tier 1 passed it. */
export const eyePassNotRunNote = (why: string) =>
	`${eyePassNotRunStart}${why}; the tier-1 pass stands.`;

/** Pure: the note of a review that did not run, and what that means: nothing was excused. */
export const eyeNotRunNote = (why: string) => `${eyeNotRunStart}${why}; the tier-1 fail stands.`;

/** Pure: whether a note is one the eye review wrote: a re-judge starts again without them. */
export const isEyeNote = (note: string) =>
	[eyeNotRunStart, eyePassNotRunStart].some((start) => note.startsWith(start)) ||
	/^(PASS, )?tolerated by eye review: /.test(note);

const count = (rows: RowFailure[]) => `${rows.length} tier-1 row${rows.length === 1 ? '' : 's'}`;

/** Pure: what the head of a passed verdict adds when the pass is the eye review's. */
export const toleratedHead = ({ verdict, tolerated = [] }: PartReport) =>
	verdict === 'pass' && tolerated.length ? `, ${count(tolerated)} tolerated by eye review` : '';

/** Pure: what the receipt line adds: a tolerated pass with its reason, or why the fail is real. */
export function eyeSummary({ verdict, eyeReview, tolerated = [] }: PartReport): string {
	if (!eyeReview) return '';
	const word = eyeVerdictWord(eyeReview);
	return verdict === 'pass'
		? `; ${eyeReview.mock ? 'MOCK ' : ''}PASS, tolerated by eye review: ${count(tolerated)} (${eyeReview.reason})`
		: `; eye review ${word}: ${eyeReview.reason}`;
}
