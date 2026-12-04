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

/** Text size within 1px, as it always was. */
function sizeDiff({ fontSize }: StyleFacts, built: StyleFacts): TypeDiff | undefined {
	if (!fontSize || !built.fontSize || apart(fontSize, built.fontSize) <= 1) return undefined;
	return { miss: [`text size ${fontSize}px`, `text size ${built.fontSize}px`], fails: true };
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

/** Line height: named from half a pixel, failed past the limit for its line. */
function leadingDiff(design: StyleFacts, built: StyleFacts): TypeDiff | undefined {
	if (design.lineHeight === undefined) return undefined;
	const gap =
		built.lineHeight === undefined ? Infinity : apart(design.lineHeight, built.lineHeight);
	if (gap < 0.5) return undefined;
	const said = (style: StyleFacts) => leadingWords(style.lineHeight, style.fontSize);
	const fails = Number.isFinite(gap) && gap > leadingLimit(design.lineHeight);
	return { miss: [said(design), said(built)], fails };
}

/** Letter spacing may differ by 0.03em of the design's text size, and by a third of a pixel. */
export const trackingLimit = (size = 0) => Math.max(0.34, size * 0.03);

/** A line may be 2px, or a tenth of the design's line, taller or shorter. */
export const leadingLimit = (line: number) => Math.max(2, line * 0.1);

/**
 * Pure: every typographic difference between a design element and the built one, each with
 * whether a row fails on it alone. A contract that states typography exactly (`exactType`) is
 * held to the numeric weight, the letter spacing and the line height; an older one to the text
 * size and bold against regular, exactly as before.
 */
export function typeDiffs(design: StyleFacts, built: StyleFacts): TypeDiff[] {
	const exact = exactType(design);
	const diffs = [
		sizeDiff(design, built),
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
