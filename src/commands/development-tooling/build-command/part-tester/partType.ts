// @harness-uid u_kw7hf3onif
import { textSize } from './partShape';
import type { StyleFacts } from './partStyle.types';

/* global getComputedStyle */
/*
 * In-page functions, like partStyle: one reading for the approved artboard and for the built
 * part, so the typography of a row is never judged against a differently measured one.
 */

const rounded = (value: number, parts: number) => Math.round(value * parts) / parts;

/**
 * How an element sets its own text, as numbers: the size, the weight as written (600 is not
 * 700), the space between letters (0 when none) and the height of a line. A line height of
 * `normal` is the font's own and has no number: it is left out.
 */
export function typeFacts(el: Element): StyleFacts {
	const style = getComputedStyle(el);
	const line = parseFloat(style.lineHeight);
	return {
		...{ fontSize: textSize(el), fontWeight: Number(style.fontWeight) || 400 },
		letterSpacing: rounded(parseFloat(style.letterSpacing) || 0, 100),
		...(Number.isFinite(line) ? { lineHeight: rounded(line, 10) } : {})
	};
}

/** One line's piece of an inline box, and how the box is broken across its lines. */
export interface LinePieces {
	count: number;
	clone: boolean;
	width: number;
	height: number;
}

/**
 * The pieces of an inline box that takes more than one line: how many, the size of the first,
 * and whether each is drawn whole (`box-decoration-break: clone`, under either name) or the box
 * is cut where the line wraps. None for a block, or for a box on one line.
 */
export function linePieces(el: Element, style: CSSStyleDeclaration): LinePieces | undefined {
	if (style.display !== 'inline') return undefined;
	const pieces = [...el.getClientRects()].filter((rect) => rect.width >= 1 && rect.height >= 1);
	if (pieces.length < 2) return undefined;
	const broken =
		style.getPropertyValue('box-decoration-break') ||
		style.getPropertyValue('-webkit-box-decoration-break');
	const [{ width, height }] = pieces;
	return { count: pieces.length, clone: broken === 'clone', width, height };
}
