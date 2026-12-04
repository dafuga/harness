// @harness-uid u_kw7hf3onif
import type { StyleFacts, StyleFragments } from './partStyle.types';

const px = (value: number) => `${value}px`;
const short = (value: number, places: number) => Number(value.toFixed(places));

/** Pure: a contract that states typography exactly: its reading wrote the letter spacing. */
export const exactType = (style: StyleFacts) => style.letterSpacing !== undefined;

/** Pure: a weight as the number to write. */
export const weightFact = (weight?: number) => `font-weight ${weight ?? 400}`;

/** Pure: letter spacing as the value to write, in em of the text size, with its pixels. */
export function trackingWords(spacing = 0, size?: number): string {
	if (!spacing) return 'letter-spacing normal';
	return size
		? `letter-spacing ${short(spacing / size, 3)}em (${px(spacing)})`
		: `letter-spacing ${px(spacing)}`;
}

/** Pure: a line height as the value to write, in pixels, with its share of the text size. */
export function leadingWords(line?: number, size?: number): string {
	if (line === undefined) return 'line-height normal';
	return size ? `line-height ${px(line)} (${short(line / size, 2)})` : `line-height ${px(line)}`;
}

/** Pure: the typography of a text in words: weight, letter spacing and line height. */
export const typeWords = ({ fontSize, fontWeight, letterSpacing, lineHeight }: StyleFacts) =>
	[
		weightFact(fontWeight),
		trackingWords(letterSpacing, fontSize),
		leadingWords(lineHeight, fontSize)
	].join(', ');

const corners = (radius?: number | 'pill') =>
	radius === undefined ? 'square corners' : `radius ${radius === 'pill' ? 'pill' : px(radius)}`;
const padded = (padding?: number[]) =>
	padding?.some(Boolean) ? `padding ${padding.map(px).join(' ')}` : 'no padding';

/** Pure: an inline box cloned on each of its lines, as what to write and what each piece gets. */
export const clonedWords = ({ count, radius, padding }: StyleFragments) =>
	`each of its ${count} line fragments drawn whole (box-decoration-break: clone, and -webkit-box-decoration-break: clone): ${corners(radius)} and ${padded(padding)} on every fragment`;

/** Pure: an inline box cut where its line wraps, the default. */
export const slicedWords =
	'box-decoration-break: slice: the box is cut where the line wraps, so the cut ends have no corners and no padding';

/** Pure: how a wrapped inline box is drawn on its lines. */
export const fragmentWords = (fragments: StyleFragments) =>
	`wraps onto ${fragments.count} lines with ${fragments.clone ? clonedWords(fragments) : slicedWords}`;

/** Pure: a phone row's type in one line: its size, its typography, and its line pieces. */
export const phoneTypeWords = (style: StyleFacts) =>
	[
		...(style.fontSize ? [px(style.fontSize)] : []),
		typeWords(style),
		...(style.fragments ? [fragmentWords(style.fragments)] : [])
	].join(', ');
