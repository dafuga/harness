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
 * It judges blind: the two pictures alone, as a person sees them at normal size. Shown the
 * tester's rows, reviewers took a row's wording ("another icon") for a fact, enlarged a glyph
 * and called a part wrong that looks the same.
 */
const rules = [
	'You are the eye review of a built UI part. Picture 1 is the approved design crop of the part. Picture 2 is the part as it was built, pictured the same way. Judge as a person would who looks at the two pictures side by side once, at normal viewing size. Do not zoom in, do not measure, and do not study the strokes of a small glyph or icon: what counts is whether that person would say the built part is wrong.',
	'REAL: the person sees that the built part is wrong: wrong content or text, a missing box or border, a wrong header, clipped or wrapped text, a clearly different colour, a wrong order, a missing or extra element, a clearly different size or shape.',
	'TOO STRICT: it looks the same to a person: a few-px size or offset difference, antialias or font rendering, a near-identical colour, one font-weight step. A difference a person would only find by enlarging the pictures is TOO STRICT: the same small icon drawn with slightly other strokes is; an icon that is missing or clearly of another colour is REAL.'
];

const reasonRule =
	'Give reason as one sentence: for "real", what is wrong and where, so the builder knows what to change; for "too-strict", what differs, if anything, and why a person would not notice it.';

const blindRule = `Answer verdict "real" when the person would see that the built part is wrong, and "too-strict" when it looks the same to them. Leave realRows an empty list. ${reasonRule}`;

/** What is added for a reviewer that is shown the rows: they are claims to check, never facts. */
const rowRules = [
	'A pixel and geometry tester failed the built part on the rows listed below. It measures far finer than a person sees and its words overstate: "another icon", "heavier" or a share of pixels may be a difference of a few pixels that nobody notices. So treat each row as a claim to check, not as a fact: a row is real only when the person looking at the two pictures at normal viewing size would see for themselves what it says.',
	`Answer verdict "real" when at least one row is real, and list those rows by number in realRows. Answer verdict "too-strict" with an empty realRows when no row is real. ${reasonRule}`
];

/** Pure: failed tier-1 rows as numbered lines: check, screen size, row, expected and seen. */
export const eyeRowLines = (rows: RowFailure[]): string[] =>
	rows.map(
		(row, index) =>
			`${index + 1}. [${row.check} ${row.viewport}] ${row.row} expected: ${row.expected}; seen: ${row.seen}`
	);

/**
 * Pure: the reviewer's instruction. By default it is blind: the two definitions and how to
 * look, with no tier-1 row. Given rows, they follow numbered, as claims to check.
 */
export const eyePrompt = (rows?: RowFailure[]): string =>
	(rows
		? [...rules, ...rowRules, 'Failed rows:', ...eyeRowLines(rows)]
		: [...rules, blindRule]
	).join('\n');

const longest = 400;

/**
 * Pure: a reviewer's answer, read strictly. Anything else than a verdict, a reason and row
 * numbers is refused, and so is an answer that contradicts itself: the caller then lets the
 * tier-1 fail stand. `shown` counts the rows the reviewer was shown: a number beyond it is
 * refused, and a real verdict that names none holds every row real. A blind reviewer was shown
 * none (`shown` left out): its real verdict holds every row real, whatever it numbers.
 */
export function readEyeAnswer(data: unknown, shown?: number): EyeAnswer {
	const said = eyeAnswerSchema.safeParse(data);
	if (!said.success) throw new Error('the answer is not a verdict, a reason and row numbers');
	const { verdict, realRows } = said.data;
	if (verdict === 'too-strict' && realRows.length)
		throw new Error('the answer calls the part too strict and names real rows at once');
	const named = [...new Set(realRows)].sort((one, other) => one - other);
	const beyond = named.find((row) => row > (shown ?? Infinity));
	if (beyond) throw new Error(`the answer names row ${beyond} of ${shown} failed rows`);
	const every = Array.from({ length: shown ?? 0 }, (_, index) => index + 1);
	const held = named.length && shown !== undefined ? named : every;
	const reason = said.data.reason.replace(/\s+/g, ' ').slice(0, longest);
	return { verdict, reason, real: verdict === 'real' ? held : [] };
}
