// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import type { EyeAnswer, EyePair } from './partEyeReview.types';
import { EyeAnswerError } from './EyeAnswerError';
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

/**
 * What is added for a blind look at a part that passed the pixel and geometry checks. Such a
 * part is mostly right, so a verdict of "real" is kept for a difference that is clear and plain.
 */
const passRule = [
	'This built part passed the pixel and geometry checks, so it is probably right. You are the second pair of eyes on it, for what those checks cannot see.',
	'Answer "real" only when the difference is clear and plain at normal viewing size: wrong or missing text, a missing or extra element, a wrong order, a clearly different colour, clipped or wrapped text, a clearly different size or shape. Any smaller difference, and any doubt, is "too-strict": the part looks right.'
];

/** What is added for a reviewer that is shown the rows: they are claims to check, never facts. */
const rowRules = [
	'A pixel and geometry tester failed the built part on the rows listed below. It measures far finer than a person sees and its words overstate: "another icon", "heavier" or a share of pixels may be a difference of a few pixels that nobody notices. So treat each row as a claim to check, not as a fact: a row is real only when the person looking at the two pictures at normal viewing size would see for themselves what it says.',
	`Answer verdict "real" when at least one row is real, and list those rows by number in realRows. Answer verdict "too-strict" with an empty realRows when no row is real. ${reasonRule}`
];

/**
 * What is added for a part with one or more covered slots. Each slot's inside is a stand-in or
 * child part that is not the part's own, so both pictures are shown with it covered.
 */
function slotRule(slots: string[]): string {
	const clean = slots.map((name) => name.replace(/-/g, ' '));
	if (clean.length === 1)
		return `In both pictures the same area is covered by one plain grey rectangle. It covers the ${clean[0]} slot: the place a page fills with its own content, which is no part of this part and held only a stand-in in each picture. The rectangle is not judged: neither it, nor its exact edges, nor anything under it is ever a reason for "real". Judge only what lies outside it.`;
	const joined = `${clean.slice(0, -1).join(', ')} and ${clean.at(-1)}`;
	return `In both pictures the same areas are covered by plain grey rectangles. They cover the ${joined} slots: the places a page fills with its own content, which are no part of this part and held only stand-ins in each picture. The rectangles are not judged: neither they, nor their exact edges, nor anything under them is ever a reason for "real". Judge only what lies outside them.`;
}

function slotNames(slot?: string | string[]): string[] {
	if (Array.isArray(slot)) return slot;
	return slot ? [slot] : [];
}

/** Pure: failed tier-1 rows as numbered lines: check, screen size, row, expected and seen. */
export const eyeRowLines = (rows: RowFailure[]): string[] =>
	rows.map(
		(row, index) =>
			`${index + 1}. [${row.check} ${row.viewport}] ${row.row} expected: ${row.expected}; seen: ${row.seen}`
	);

/**
 * Pure: the reviewer's instruction. By default it is blind: the two definitions and how to
 * look, with no tier-1 row. Given rows, they follow numbered, as claims to check. Given a slot,
 * it says that the covered area is one and is not judged; without one it says nothing of it. A
 * look at a part that passed says so, and keeps "real" for a clear difference; it has no rows.
 */
export function eyePrompt(
	rows?: RowFailure[],
	slot?: string | string[],
	look?: EyePair['look']
): string {
	const names = slotNames(slot);
	const told = names.length ? [...rules, slotRule(names)] : rules;
	const asked = rows ? [...rowRules, 'Failed rows:', ...eyeRowLines(rows)] : [blindRule];
	return [...told, ...(look === 'pass' ? passRule : []), ...asked].join('\n');
}

/**
 * Pure: the instruction for one picture pair, as the model is given it and as the kept answer
 * is keyed by it: with the rows only for a reviewer that reads them, and any covered slots.
 */
export const eyePairPrompt = (
	pair: Pick<EyePair, 'rows' | 'slot' | 'slots' | 'look'>,
	rows?: boolean
) =>
	eyePrompt(
		rows && !pair.look ? pair.rows : undefined,
		pair.slots?.length ? pair.slots : pair.slot,
		pair.look
	);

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
	if (!said.success)
		throw new EyeAnswerError('the answer is not a verdict, a reason and row numbers');
	const { verdict, realRows } = said.data;
	if (verdict === 'too-strict' && realRows.length)
		throw new EyeAnswerError('the answer calls the part too strict and names real rows at once');
	const named = [...new Set(realRows)].sort((one, other) => one - other);
	const beyond = named.find((row) => row > (shown ?? Infinity));
	if (beyond) throw new EyeAnswerError(`the answer names row ${beyond} of ${shown} failed rows`);
	const every = Array.from({ length: shown ?? 0 }, (_, index) => index + 1);
	const held = named.length && shown !== undefined ? named : every;
	const reason = said.data.reason.replace(/\s+/g, ' ').slice(0, longest);
	return { verdict, reason, real: verdict === 'real' ? held : [] };
}
