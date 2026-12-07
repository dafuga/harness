// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';

function isHiddenEl(el: Element): boolean {
	const s = globalThis.getComputedStyle(el);
	if (/^(hidden|collapse)$/.test(s.visibility) || Number(s.opacity) === 0) return true;
	if (
		/^rect\(0px[, ]+0px[, ]+0px[, ]+0px\)$/.test(s.clip) ||
		/^inset\((?:50|100)%/.test(s.clipPath)
	)
		return true;
	const r = el.getBoundingClientRect();
	return /^(hidden|clip)$/.test(s.overflow) && r.width <= 1 && r.height <= 1;
}

function isHidden(node: Element): boolean {
	for (let el: Element | null = node; el; el = el.parentElement) if (isHiddenEl(el)) return true;
	return false;
}

function isBehindOverlay(node: Element, under: Element): boolean {
	const view = globalThis.innerWidth * globalThis.innerHeight;
	const clear = new Set(['rgba(0, 0, 0, 0)', 'transparent']);
	for (let el: Element | null = node; el && !el.contains(under); el = el.parentElement) {
		if (el.matches('dialog,[role="dialog"],[aria-modal="true"]')) return true;
		const s = globalThis.getComputedStyle(el);
		const r = el.getBoundingClientRect();
		const big = r.width * r.height >= view * 0.15 || /^(fixed|sticky)$/.test(s.position);
		if (
			big &&
			(!clear.has(s.backgroundColor) || Boolean(s.backdropFilter && s.backdropFilter !== 'none'))
		)
			return true;
	}
	return false;
}

function clipVisibleRect(own: Element, raw: DOMRect): DOMRect | undefined {
	const clipRe = /^(hidden|clip|auto|scroll)$/;
	let left = Math.max(0, raw.left),
		top = Math.max(0, raw.top),
		right = Math.min(globalThis.innerWidth, raw.right),
		bottom = Math.min(globalThis.innerHeight, raw.bottom);
	for (
		let el = own.parentElement;
		el && el !== globalThis.document.documentElement;
		el = el.parentElement
	) {
		const s = globalThis.getComputedStyle(el);
		const r = el.getBoundingClientRect();
		if (clipRe.test(s.overflowX)) {
			left = Math.max(left, r.left);
			right = Math.min(right, r.right);
		}
		if (clipRe.test(s.overflowY)) {
			top = Math.max(top, r.top);
			bottom = Math.min(bottom, r.bottom);
		}
	}
	return right - left > 2 && bottom - top > 2
		? new globalThis.DOMRect(left, top, right - left, bottom - top)
		: undefined;
}

function coveredTextsInPage(): [string, string][] {
	const doc = globalThis.document;
	const clear = new Set(['rgba(0, 0, 0, 0)', 'transparent']);
	const words = (node: Node) =>
		(node.textContent ?? '')
			.replace(/(?:\\[nrt]|[\s\u200b-\u200d\ufeff])+/g, ' ')
			.trim()
			.slice(0, 40);
	const lines = (text: Node) => {
		const r = doc.createRange();
		r.selectNodeContents(text);
		return [...r.getClientRects()];
	};
	const texts = (under: Node) => {
		const w = doc.createTreeWalker(under, 4);
		const out: Node[] = [];
		while (w.nextNode()) if (words(w.currentNode)) out.push(w.currentNode);
		return out.filter((t) => !t.parentElement!.closest('svg') && !isHidden(t.parentElement!));
	};
	const crosses = (top: Element, own: Element, l: DOMRect) =>
		texts(top)
			.filter((n) => !isBehindOverlay(n.parentElement!, own))
			.flatMap(lines)
			.some(
				(o) =>
					Math.min(l.right, o.right) - Math.max(l.left, o.left) > 2 &&
					Math.min(l.bottom, o.bottom) - Math.max(l.top, o.top) > 2
			);
	const cover = (top: Element, own: Element) => {
		let box: Element | null = top;
		while (box && !box.contains(own) && clear.has(globalThis.getComputedStyle(box).backgroundColor))
			box = box.parentElement;
		return box?.contains(own) === false ? box : undefined;
	};
	return texts(doc.body).flatMap((text) =>
		lines(text).flatMap((raw): [string, string][] => {
			const own = text.parentElement!;
			const l = clipVisibleRect(own, raw);
			if (!l) return [];
			const top = doc.elementFromPoint((l.left + l.right) / 2, (l.top + l.bottom) / 2);
			if (!top || top.contains(own) || own.contains(top) || isBehindOverlay(top, own)) return [];
			const hit = cover(top, own);
			return hit || crosses(top, own, l) ? [[words(own), words(hit ?? top)]] : [];
		})
	);
}

function isPageRootBox(el: Element): boolean {
	if (el === globalThis.document.body || el === globalThis.document.documentElement) return true;
	if (el.matches('.hub-shell-frame, .hub-shell-content, main')) return true;
	if (el.matches('.card, article, [role="dialog"], [aria-modal="true"]')) return false;
	if (!el.parentElement?.matches('body, .hub-shell-frame, .hub-shell-content')) return false;
	return el.getBoundingClientRect().height >= globalThis.innerHeight * 0.8;
}

function spilledTextsInPage(): [string, number][] {
	const doc = globalThis.document;
	const clear = new Set(['rgba(0, 0, 0, 0)', 'transparent']);
	const boxed = (el: Element) => {
		const s = globalThis.getComputedStyle(el);
		const edged = parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none';
		return el === doc.body || !clear.has(s.backgroundColor) || edged;
	};
	const words = (node: Node) =>
		(node.textContent ?? '')
			.replace(/(?:\\[nrt]|[\s\u200b-\u200d\ufeff])+/g, ' ')
			.trim()
			.slice(0, 40);
	const spill = (text: Node) => {
		let box: Element | null = text.parentElement!.closest('*');
		while (box && !boxed(box)) box = box.parentElement;
		const held = box && !isPageRootBox(box) ? box.getBoundingClientRect() : undefined;
		const range = doc.createRange();
		range.selectNodeContents(text);
		const past = [...range.getClientRects()].map((line) =>
			held ? Math.max(line.bottom - held.bottom, held.top - line.top) : 0
		);
		return Math.max(0, ...past);
	};
	const walker = doc.createTreeWalker(doc.body, 4);
	const spilled: [string, number][] = [];
	while (walker.nextNode()) {
		const text = walker.currentNode;
		if (!words(text) || text.parentElement!.closest('svg') || isHidden(text.parentElement!))
			continue;
		const by = spill(text);
		if (by > 0.5) spilled.push([words(text), Math.round(by)]);
	}
	return spilled;
}

/**
 * Texts with something drawn over them: for each line of letters, what is on top at its centre.
 * It counts when other letters cross the line, or when a small filled box lies over it. A dialog,
 * large panel, or fixed bar over the page behind it is meant and does not count; visually hidden
 * labels are skipped. Returns [text underneath, text of what covers it] pairs.
 */
export function coveredTexts(page: Page): Promise<[string, string][]> {
	return page.evaluate(
		`(() => { ${isHiddenEl}; ${isHidden}; ${isBehindOverlay}; ${clipVisibleRect}; return (${coveredTextsInPage})(); })()`
	);
}

/**
 * Texts whose letters run past the top or bottom of the nearest box that holds them (anything
 * with a fill or border, short of the page itself), with how many pixels. A list that continues
 * below the artboard is not counted; text cut by its own card is. Visually hidden labels are
 * skipped.
 */
export function spilledTexts(page: Page): Promise<[string, number][]> {
	return page.evaluate(
		`(() => { ${isHiddenEl}; ${isHidden}; ${isPageRootBox}; return (${spilledTextsInPage})(); })()`
	);
}
