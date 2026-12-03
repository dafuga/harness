// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';

/**
 * Texts with something drawn over them: for each line of letters, what is on top at its centre.
 * It counts when other letters cross the line, or when a small filled box lies over it. A large
 * panel or a fixed bar over the page behind it is meant, as a drawer is, and does not count.
 * Returns [text underneath, text of what covers it] pairs.
 */
export function coveredTexts(page: Page): Promise<[string, string][]> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const view = globalThis.innerWidth * globalThis.innerHeight;
		const clear = new Set(['rgba(0, 0, 0, 0)', 'transparent']);
		const filled = (el: Element) => !clear.has(globalThis.getComputedStyle(el).backgroundColor);
		const words = (node: Node) => (node.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
		const lines = (text: Node) => {
			const range = doc.createRange();
			range.selectNodeContents(text);
			return [...range.getClientRects()];
		};
		const texts = (under: Node) => {
			const walker = doc.createTreeWalker(under, 4);
			const found: Node[] = [];
			while (walker.nextNode()) found.push(walker.currentNode);
			return found.filter((text) => words(text) && !text.parentElement!.closest('svg'));
		};
		/** Letters under `top` that cross this line by more than two pixels each way. */
		const crosses = (top: Element, line: DOMRect) =>
			texts(top)
				.flatMap(lines)
				.some(
					(other) =>
						Math.min(line.right, other.right) - Math.max(line.left, other.left) > 2 &&
						Math.min(line.bottom, other.bottom) - Math.max(line.top, other.top) > 2
				);
		/** The filled element over `under`, between `top` and the element both share. */
		const cover = (top: Element, under: Element) => {
			let el: Element | null = top;
			while (el && !el.contains(under) && !filled(el)) el = el.parentElement;
			return el?.contains(under) === false ? el : undefined;
		};
		const meant = (box: Element) => {
			const { width, height } = box.getBoundingClientRect();
			const { position } = globalThis.getComputedStyle(box);
			return width * height >= view * 0.15 || position === 'fixed' || position === 'sticky';
		};
		return texts(doc.body).flatMap((text) => {
			const own = text.parentElement!;
			return lines(text).flatMap((line): [string, string][] => {
				const top = doc.elementFromPoint(
					(line.left + line.right) / 2,
					(line.top + line.bottom) / 2
				);
				if (!top || top.contains(own) || own.contains(top)) return [];
				const box = cover(top, own);
				const over = box ? !meant(box) : crosses(top, line);
				return over ? [[words(own), words(box ?? top)]] : [];
			});
		});
	});
}

/**
 * Texts whose letters run past the top or bottom of the nearest box that holds them (anything
 * with a fill or border, short of the page itself), with how many pixels. A list that continues
 * below the artboard is not counted; text cut by its own card is.
 */
export function spilledTexts(page: Page): Promise<[string, number][]> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const clear = new Set(['rgba(0, 0, 0, 0)', 'transparent']);
		const boxed = (el: Element) => {
			const s = globalThis.getComputedStyle(el);
			const edged = parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none';
			return el === doc.body || !clear.has(s.backgroundColor) || edged;
		};
		const words = (node: Node) => (node.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
		const spill = (text: Node) => {
			const holder = text.parentElement!.closest('*');
			let box: Element | null = holder;
			while (box && !boxed(box)) box = box.parentElement;
			const held = box && box !== doc.body ? box.getBoundingClientRect() : undefined;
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
			if (!words(text) || text.parentElement!.closest('svg')) continue;
			const by = spill(text);
			if (by > 0.5) spilled.push([words(text), Math.round(by)]);
		}
		return spilled;
	});
}
