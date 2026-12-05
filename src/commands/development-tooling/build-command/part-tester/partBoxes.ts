// @harness-uid u_kw7hf3onif
import { colourParts, shownBox } from './partLook';
import type { SeenBox, SeenMark } from './partLook.types';
import { boxFacts, onWhite } from './partStyle';
import type { Edges } from './partVisibility.types';

/* global getComputedStyle */
/*
 * In-page functions, like partStyle: what a built part paints around its rows and the characters
 * it draws as text, read with the same functions as the approved artboard.
 */

const worded = /[\p{L}\p{N}]/u;
const unseen = 'script,style,template,noscript,title';
const tidy = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').trim();

/** The background of the first box painted behind an element, inside the part. */
function groundOf(el: Element, root: Element): string | undefined {
	for (let at = el.parentElement; at && root.contains(at); at = at.parentElement) {
		const { background } = boxFacts(at);
		if (background) return background;
	}
	return undefined;
}

/** Every element of the part a person can see that paints a background or a border, with what it paints. */
export function seenBoxes(root: Element): SeenBox[] {
	return [...root.querySelectorAll('*')].flatMap((el) => {
		const edges = el.closest(unseen) ? null : shownBox(el);
		const style = edges ? boxFacts(el) : {};
		if (!edges || style.width === undefined) return [];
		const ground = style.background ? undefined : groundOf(el, root);
		const round = edges.map((edge) => Math.round(edge)) as Edges;
		return [{ edges: round, style, ...(ground ? { ground } : {}) }];
	});
}

/** A text that is no word, with the colour on white, size and weight it is drawn in. */
function markOf(text: string, style: CSSStyleDeclaration): SeenMark[] {
	if (!text || worded.test(text)) return [];
	const fontSize = Math.round(parseFloat(style.fontSize) * 10) / 10;
	const fontWeight = Number(style.fontWeight) || 400;
	return [{ text, style: { colour: onWhite(colourParts(style.color)), fontSize, fontWeight } }];
}

/** The text a `::before` or `::after` box draws, when it draws a quoted string. */
function pseudoText(el: Element, which: '::before' | '::after') {
	const style = getComputedStyle(el, which);
	const quoted = /^["'](.*)["']$/s.exec(style.content);
	return style.display === 'none' || !quoted ? [] : markOf(tidy(quoted[1]), style);
}

/** Every character a person can see drawn as text that is no word: its own text, or a pseudo box's. */
export function seenMarks(root: Element): SeenMark[] {
	return [root, ...root.querySelectorAll('*')].flatMap((el) => {
		if (el.closest(unseen) || !shownBox(el)) return [];
		const style = getComputedStyle(el);
		const own = [...el.childNodes].filter((node) => node.nodeType === 3);
		return [
			...pseudoText(el, '::before'),
			...own.flatMap((node) => markOf(tidy(node.textContent), style)),
			...pseudoText(el, '::after')
		];
	});
}

/** The boxes and marks of a built part, for the checks against the approved artboard. */
export const partBoxes = (root: Element) => ({ boxes: seenBoxes(root), marks: seenMarks(root) });
