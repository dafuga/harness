// @harness-uid u_kw7hf3onif
import type { StyleBorder, StyleEdge, StyleFacts, StyleRing, StyleSide } from './partStyle.types';
import { exactType, fragmentWords, typeWords } from './partTypeWords';

const sides: StyleSide[] = ['top', 'right', 'bottom', 'left'];
const px = (value: number) => `${value}px`;

/** Pure: a border as its drawn sides; one edge stands for all four. */
export function borderSides(border?: StyleBorder): Partial<Record<StyleSide, StyleEdge>> {
	if (!border) return {};
	if (!('width' in border)) return border;
	return Object.fromEntries(sides.map((side) => [side, border]));
}

const edgeWords = (edge: StyleEdge) => `${px(edge.width)} ${edge.line} ${edge.colour}`;

/** Pure: a border in words: `border 1px solid rgb(...)`, each side alone when they differ, or none. */
export function borderWords(border?: StyleBorder): string {
	if (!border) return 'no border';
	if ('width' in border) return `border ${edgeWords(border)}`;
	const drawn = sides.flatMap((side) => (border[side] ? [[side, border[side]] as const] : []));
	return drawn.map(([side, edge]) => `border-${side} ${edgeWords(edge)}`).join(', ');
}

/** Pure: a corner radius in words. */
export const radiusWords = (radius?: number | 'pill') =>
	radius === undefined ? 'square corners' : `radius ${radius === 'pill' ? 'pill' : px(radius)}`;

/** Pure: padding in words, in the order of the CSS shorthand. */
export const paddingWords = (padding?: number[]) =>
	padding?.some(Boolean) ? `padding ${padding.map(px).join(' ')}` : 'no padding';

/** The outline of a focused field, in words; one that was not read focused has none. */
export const outlineWords = (outline?: string) =>
	outline && outline !== 'none' ? `outline ${outline}` : 'no outline';

export const ringWords = (ring?: StyleRing) =>
	ring ? `ring ${px(ring.width)} ${ring.colour}` : 'no ring';

/** What a field draws beyond its box, in words: its placeholder's colour and its ring. */
const fieldWords = ({ placeholder, ring, outline }: StyleFacts) => [
	placeholder && `placeholder ${placeholder}`,
	ring && ringWords(ring),
	outline && outlineWords(outline)
];

/** Pure: a weight as the class a person tells apart: bold from 600, regular below. */
export const weightWords = (weight: number) => (weight >= 600 ? 'bold' : 'regular');

/**
 * Pure: how an element draws its text. A contract that read the typography says it as numbers
 * (weight, letter spacing, line height); an older one says bold or regular.
 */
function textWords(style: StyleFacts): string {
	const { colour, fontSize, fontWeight } = style;
	const sized = [colour, fontSize && px(fontSize)].filter(Boolean).join(' ');
	if (exactType(style)) return `text ${sized}, ${typeWords(style)}`;
	return `text ${[sized, fontWeight && weightWords(fontWeight)].filter(Boolean).join(' ')}`;
}

/** Pure: everything an element draws, in one line of plain words, its box first. */
export function styleWords(style: StyleFacts): string {
	const { width, height, background, border, fragments } = style;
	const painted = width !== undefined;
	return [
		painted && `${width}x${height}px`,
		background && `background ${background}`,
		border && borderWords(border),
		painted && radiusWords(style.radius),
		style.padding && paddingWords(style.padding),
		fragments && fragmentWords(fragments),
		style.colour && textWords(style),
		...fieldWords(style)
	]
		.filter(Boolean)
		.join(', ');
}
