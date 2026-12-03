// @harness-uid u_kw7hf3onif
import type { LookShape, TextShape } from './partLook.types';
import { colourAlpha } from './partVisibility';

/* global document, getComputedStyle */
/*
 * In-page functions, like partVisibility. One reading serves both sides: the approved artboard
 * at the contract stage and the built part in the tester.
 */

/** The size of an element's own text, in pixels to one decimal. */
export const textSize = (el: Element) =>
	Math.round(parseFloat(getComputedStyle(el).fontSize) * 10) / 10;

/** The element holds text of its own, outside its child elements: its font size is that text's. */
export const ownText = (el: Element) =>
	[...el.childNodes].some((node) => node.nodeType === 3 && /\S/.test(node.textContent ?? ''));

/** How many lines an element's content takes: boxes whose middles differ by half a height. */
export function textLines(el: Element): number {
	const range = document.createRange();
	range.selectNodeContents(el);
	const middles: number[] = [];
	for (const rect of range.getClientRects()) {
		if (rect.width < 1 || rect.height < 1) continue;
		const middle = (rect.top + rect.bottom) / 2;
		if (!middles.some((other) => Math.abs(other - middle) < rect.height / 2)) middles.push(middle);
	}
	return middles.length;
}

/**
 * The size and lines of a text as its element draws it. The size is left out when the element
 * has no text of its own, the lines when it also holds other elements' text: neither would be
 * this text's.
 */
export function textShape(el: Element): TextShape {
	const own = ownText(el);
	const leaf = ![...el.children].some((child) => /\S/.test(child.textContent ?? ''));
	return {
		...(own ? { size: textSize(el) } : {}),
		...(own && leaf ? { lines: textLines(el) } : {})
	};
}

/** An element draws a box of its own: a border on three sides or more, a shadow, or a solid background. */
function drawsBox(el: Element): boolean {
	const style = getComputedStyle(el);
	const sides = ['top', 'right', 'bottom', 'left'].filter(
		(side) =>
			!/none|hidden/.test(style.getPropertyValue(`border-${side}-style`)) &&
			parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0 &&
			colourAlpha(style.getPropertyValue(`border-${side}-color`)) >= 0.1
	);
	const edged = sides.length >= 3 || style.boxShadow !== 'none';
	return edged || colourAlpha(style.backgroundColor) >= 0.5;
}

/**
 * The box a control draws: the first of the given elements (the control, what is inside it, a
 * box closely around it) with a border, a shadow or a solid background, at least 8px each way.
 */
export function drawnShape(candidates: Element[]): LookShape | undefined {
	for (const el of candidates) {
		const { width, height } = el.getBoundingClientRect();
		if (width < 8 || height < 8 || !drawsBox(el)) continue;
		return { width: Math.round(width), height: Math.round(height) };
	}
	return undefined;
}
