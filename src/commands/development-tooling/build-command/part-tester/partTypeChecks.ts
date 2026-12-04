// @harness-uid u_kw7hf3onif
import type { StyleFacts, StyleFragments, StyleMiss } from './partStyle.types';
import { weightWords } from './partStyleWords';
import { clonedWords, exactType, leadingWords, slicedWords } from './partTypeWords';
import { trackingWords, weightFact } from './partTypeWords';

/** One typographic difference of a row, and whether the row fails on it alone. */
export interface TypeDiff {
	miss: StyleMiss;
	fails: boolean;
}

const bold = (weight: number) => weight >= 600;
const apart = (one = 0, other = 0) => Math.abs(one - other);

/** Text size within the limit: 1px at the desktop size, as it always was. */
function sizeDiff({ fontSize }: StyleFacts, built: StyleFacts, limit: number) {
	if (!fontSize || !built.fontSize || apart(fontSize, built.fontSize) <= limit) return undefined;
	const miss: StyleMiss = [`text size ${fontSize}px`, `text size ${built.fontSize}px`];
	return { miss, fails: true };
}

/** A contract without exact typography: bold (600 or more) against regular, and no more. */
function boldDiff({ fontWeight }: StyleFacts, built: StyleFacts): TypeDiff | undefined {
	if (!fontWeight || !built.fontWeight || bold(fontWeight) === bold(built.fontWeight))
		return undefined;
	const said = (weight: number) => `${weightWords(weight)} text (${weight})`;
	return { miss: [said(fontWeight), said(built.fontWeight)], fails: true };
}

/**
 * The weight as a number. One step (600 against 700) is named and never fails alone: a person
 * does not tell it apart at a glance, and the eye review calls it too strict. Two steps, or
 * bold against regular, fail.
 */
function weightDiff({ fontWeight }: StyleFacts, built: StyleFacts): TypeDiff | undefined {
	if (!fontWeight || !built.fontWeight || fontWeight === built.fontWeight) return undefined;
	const fails =
		bold(fontWeight) !== bold(built.fontWeight) || apart(fontWeight, built.fontWeight) >= 200;
	return { miss: [weightFact(fontWeight), weightFact(built.fontWeight)], fails };
}

/** Letter spacing: named from a twentieth of a pixel, failed past the limit for its text size. */
function trackingDiff(design: StyleFacts, built: StyleFacts): TypeDiff | undefined {
	const gap = apart(design.letterSpacing, built.letterSpacing);
	if (built.letterSpacing === undefined || gap < 0.05) return undefined;
	const said = (style: StyleFacts) => trackingWords(style.letterSpacing, style.fontSize);
	return { miss: [said(design), said(built)], fails: gap > trackingLimit(design.fontSize) };
}

/**
 * Line height: named from half a pixel, and never failed alone. On one line it moves what
 * follows by a few pixels, which a person does not see: parts that pass today differ by up to
 * 5px (measured, see the limits below). The contract and the brief state it exactly.
 */
function leadingDiff(design: StyleFacts, built: StyleFacts): TypeDiff | undefined {
	if (design.lineHeight === undefined) return undefined;
	if (built.lineHeight !== undefined && apart(design.lineHeight, built.lineHeight) < 0.5)
		return undefined;
	const said = (style: StyleFacts) => leadingWords(style.lineHeight, style.fontSize);
	return { miss: [said(design), said(built)], fails: false };
}

/**
 * Letter spacing may differ by 0.03em of the design's text size, and by a third of a pixel.
 * Measured on 34 parts that pass today: the widest difference is 0.32px (0.02em of 16px text);
 * the fault this check was written for is 0.72px (0.06em of 12px text).
 */
export const trackingLimit = (size = 0) => Math.max(0.34, size * 0.03);

/**
 * How far a text size may be off. 1px at the desktop size, as before. 2px at the phone size,
 * where it was never judged: two of four sections that pass today are 2px off there.
 */
export const sizeLimit = { desktop: 1, phone: 2 };

/**
 * Pure: every typographic difference between a design element and the built one, each with
 * whether a row fails on it alone. A contract that states typography exactly (`exactType`) is
 * held to the numeric weight, the letter spacing and the line height; an older one to the text
 * size and bold against regular, exactly as before. Failed alone: the text size, bold against
 * regular or two weight steps, letter spacing past its limit. Named only: one weight step and
 * the line height.
 */
export function typeDiffs(design: StyleFacts, built: StyleFacts, size = sizeLimit.desktop) {
	const exact = exactType(design);
	const diffs = [
		sizeDiff(design, built, size),
		exact ? weightDiff(design, built) : boldDiff(design, built),
		...(exact ? [trackingDiff(design, built), leadingDiff(design, built)] : [])
	];
	return diffs.filter((diff): diff is TypeDiff => Boolean(diff));
}

const said = (fragments: StyleFragments) =>
	fragments.clone ? clonedWords(fragments) : slicedWords;
const near = (one: number | 'pill' = 0, other: number | 'pill' = 0) =>
	one === other || (one !== 'pill' && other !== 'pill' && apart(one, other) <= 2);

/**
 * Pure: an inline box both sides draw on several lines must be broken the same way: each piece
 * whole (`box-decoration-break: clone`) or the box cut at the line break. `pieces` also holds
 * the corners and padding of each cloned piece within 2px: where the box itself is not compared.
 * A design that drew no wrapped box, or a contract that never read one, asks for nothing.
 */
export function fragmentMiss(
	design: StyleFacts,
	built: StyleFacts,
	pieces = false
): StyleMiss | undefined {
	const [wanted, drawn] = [design.fragments, built.fragments];
	if (!wanted || !drawn) return undefined;
	if (wanted.clone !== drawn.clone) return [said(wanted), said(drawn)];
	if (!pieces || !wanted.clone) return undefined;
	const none = [0, 0, 0, 0];
	const padded = (wanted.padding ?? none).every((side, at) =>
		near(side, (drawn.padding ?? none)[at])
	);
	return near(wanted.radius, drawn.radius) && padded ? undefined : [said(wanted), said(drawn)];
}

/**
 * Pure: what one row is failed on. Once anything fails, every typographic difference is named
 * with it, also the ones that never fail alone, so one retry can set them all to the design's.
 */
export function namedMisses(hard: (StyleMiss | undefined)[], type: TypeDiff[]): StyleMiss[] {
	const failed = hard.filter((miss): miss is StyleMiss => Boolean(miss));
	if (!failed.length && !type.some((diff) => diff.fails)) return [];
	return [...failed, ...type.map((diff) => diff.miss)];
}
