// @harness-uid u_kw7hf3onif
import type { ClippedText } from './partVisibility.types';
/* global document, getComputedStyle, innerWidth, NodeFilter */
/* In-page functions, like partVisibility: bundled into one script and run inside Chromium. */

const skipExtent = '[data-layout-slot],script,style,template,noscript';

/** What a person would scroll sideways to: the document's width and what reaches furthest right. */
export function sideways(root: Element): { wide: number; over: string } {
	const wide = document.documentElement.scrollWidth;
	let far = innerWidth + 1;
	let over = '';
	for (const el of root.querySelectorAll('*')) {
		const { right, width, height } = el.getBoundingClientRect();
		// Of two that reach as far, the deeper one is named: it is the one a worker must fit.
		if (right < far || width < 1 || height < 1) continue;
		const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
		far = right;
		over = `${text ? `"${text}"` : `<${el.localName}>`} ends at x ${Math.round(right)}`;
	}
	return { wide, over };
}

function visibleElementRight(root: Element, start: number): number {
	let maxRight = start;
	for (const el of root.querySelectorAll('*')) {
		if (el.closest(skipExtent)) continue;
		const style = getComputedStyle(el);
		if (style.display === 'none' || style.visibility !== 'visible') continue;
		const rect = el.getBoundingClientRect();
		if (rect.width >= 1 && rect.height >= 1 && rect.right > maxRight) maxRight = rect.right;
	}
	return maxRight;
}

function clippedEntry(
	text: string,
	rect: DOMRect,
	parent: Element,
	box: DOMRect
): ClippedText | undefined {
	if (rect.right > box.right + 2) {
		return {
			text,
			fullWidth: Math.round(rect.width),
			shownWidth: Math.max(0, Math.round(box.right - rect.left))
		};
	}
	const { overflowX } = getComputedStyle(parent);
	const clipsX = overflowX === 'hidden' || overflowX === 'clip';
	if (!clipsX || parent.scrollWidth <= parent.clientWidth + 2) return undefined;
	return {
		text,
		fullWidth: Math.round(parent.scrollWidth),
		shownWidth: Math.round(parent.clientWidth)
	};
}

function measureTextNode(
	node: Text,
	box: DOMRect
): { right: number; clipped?: ClippedText } | null {
	const parent = node.parentElement;
	const text = node.data.replace(/\s+/g, ' ').trim();
	if (!text || !parent || parent.closest(skipExtent)) return null;
	const style = getComputedStyle(parent);
	if (style.display === 'none' || style.visibility !== 'visible') return null;
	const range = document.createRange();
	range.selectNodeContents(node);
	const rect = range.getBoundingClientRect();
	if (rect.width < 1 || rect.height < 1) return null;
	return { right: rect.right, clipped: clippedEntry(text, rect, parent, box) };
}

/** Measure visible horizontal content extent and horizontally clipped/overflowing text inside `#part`. */
export function partExtent(root: Element): {
	contentWidth?: number;
	clippedTexts?: ClippedText[];
} {
	const box = root.getBoundingClientRect();
	if (box.width < 1) return {};
	let maxRight = visibleElementRight(root, box.left);
	const clippedTexts: ClippedText[] = [];
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
		const seen = measureTextNode(node, box);
		if (!seen) continue;
		if (seen.right > maxRight) maxRight = seen.right;
		if (seen.clipped) clippedTexts.push(seen.clipped);
	}
	const contentWidth = Math.max(0, Math.ceil(maxRight - box.left));
	return { contentWidth, ...(clippedTexts.length ? { clippedTexts } : {}) };
}
