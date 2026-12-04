// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import type { EyeAnswer } from './partEyeReview.types';
import type { RowFailure } from './partTester.types';

/** The answer a reviewer is asked for; `realRows` numbers the failed rows from 1. */
export const eyeAnswerSchema = z.strictObject({
	verdict: z.enum(['real', 'too-strict']),
	reason: z.string().trim().min(8),
	realRows: z.array(z.number().int().positive())
});

/**
 * What the reviewer decides, in the owner's own definitions of a real and a too strict fail.
 * The pictures are judged first and the rows only as the tester's claims: shown as plain facts,
 * a row's wording ("another icon") made reviewers call a part wrong that looks the same.
 */
const rules = [
	'You are the eye review of a built UI part. Picture 1 is the approved design crop of the part. Picture 2 is the part as it was built, pictured the same way. First look at the two pictures as a person comparing them side by side at their real size would, without zooming in, and settle what that person would notice.',
	'REAL: the person sees that the built part is wrong: wrong content or text, a missing box or border, a wrong header, clipped or wrapped text, a clearly different colour, a wrong order, a missing or extra element, a clearly different size or shape.',
	'TOO STRICT: it looks the same to a person: a few-px size or offset difference, antialias or font rendering, a near-identical colour, one font-weight step.',
	'A pixel and geometry tester failed the built part on the rows listed below. It measures far finer than a person sees and its words overstate: "another icon", "heavier" or a share of pixels may be a difference of a few pixels that nobody notices. So treat each row as a claim to check, not as a fact: a row is real only when the person looking at the two pictures at real size would see for themselves what it says. If they would have to zoom in or measure to find it, the row is too strict. A row the pictures cannot show (it was measured at another screen size than the pictures, or names something outside them) is real.',
	'Answer verdict "real" when at least one row is real, and list those rows by number in realRows. Answer verdict "too-strict" with an empty realRows when no row is real. Give reason as one sentence: for "real", what is wrong and where, so the builder knows what to change; for "too-strict", what differs and why a person would not notice it.'
];

const rowLine = (row: RowFailure, index: number) =>
	`${index + 1}. [${row.check} ${row.viewport}] ${row.row} expected: ${row.expected}; seen: ${row.seen}`;

/** Pure: the reviewer's instruction: the two definitions, then the failed tier-1 rows, numbered. */
export const eyePrompt = (rows: RowFailure[]): string =>
	[...rules, 'Failed rows:', ...rows.map(rowLine)].join('\n');

const longest = 400;

/**
 * Pure: a reviewer's answer, read strictly. Anything else than a verdict, a reason and numbers
 * of rows that were shown is refused, and so is an answer that contradicts itself: the caller
 * then lets the tier-1 fail stand. A real verdict that names no row holds every row real.
 */
export function readEyeAnswer(data: unknown, count: number): EyeAnswer {
	const said = eyeAnswerSchema.safeParse(data);
	if (!said.success) throw new Error('the answer is not a verdict, a reason and row numbers');
	const named = [...new Set(said.data.realRows)].sort((one, other) => one - other);
	const beyond = named.find((row) => row > count);
	if (beyond) throw new Error(`the answer names row ${beyond} of ${count} failed rows`);
	const { verdict } = said.data;
	if (verdict === 'too-strict' && named.length)
		throw new Error('the answer calls the part too strict and names real rows at once');
	const every = Array.from({ length: count }, (_, index) => index + 1);
	const held = named.length ? named : every;
	const reason = said.data.reason.replace(/\s+/g, ' ').slice(0, longest);
	return { verdict, reason, real: verdict === 'real' ? held : [] };
}
