// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import { missingTexts, plainText } from './designContentInventory';
import type { ArtboardPart, Box, ChangedRegion, ChangeMeasure } from './designChange.types';

/** Boxes nearer than this on both axes are one changed region. */
const near = 24;

/**
 * What a person reads on a rendered artboard, part by part in document order, and all of its text
 * and labels. A part is an element with text of its own, or a picture or field.
 */
export async function artboardParts(page: Page): Promise<{ parts: ArtboardPart[]; shown: string }> {
	const read = await page.evaluate(() => {
		const { body } = globalThis.document;
		const all = [...body.querySelectorAll('*')];
		const leaves = ['svg', 'img', 'input', 'textarea', 'select'];
		const parts = all.flatMap((el) => {
			const tag = el.tagName.toLowerCase();
			if (['style', 'script', 'template'].includes(tag)) return [];
			if (tag !== 'svg' && el.closest('svg')) return [];
			const text = [...el.childNodes]
				.map((node) => (node.nodeType === 3 ? (node.textContent ?? '') : ''))
				.join(' ')
				.replace(/\s+/g, ' ')
				.trim();
			const box = el.getBoundingClientRect();
			if ((!text && !leaves.includes(tag)) || box.width < 1 || box.height < 1) return [];
			const [x, y, width, height] = [box.x, box.y, box.width, box.height].map(Math.round);
			return [{ tag, text, x, y, width, height }];
		});
		const named = ['aria-label', 'title', 'alt', 'placeholder', 'value'];
		const labels = all.flatMap((el) => named.map((name) => el.getAttribute(name) ?? ''));
		return { parts, shown: [body.innerText, ...labels].join('\n') };
	});
	return {
		shown: read.shown,
		parts: read.parts.map(({ tag, ...part }) => ({
			...part,
			key: tag + '|' + plainText(part.text)
		}))
	};
}

/**
 * The parts only one artboard has, from the longest run of parts both have in document order. A
 * part that only moved or changed its style is on both sides and so in neither list.
 * @pure
 */
export function changedParts(
	old: ArtboardPart[],
	drawn: ArtboardPart[]
): { removed: ArtboardPart[]; added: ArtboardPart[] } {
	const cols = drawn.length + 1;
	const run = new Uint32Array((old.length + 1) * cols);
	for (let i = old.length - 1; i >= 0; i--)
		for (let j = drawn.length - 1; j >= 0; j--)
			run[i * cols + j] =
				old[i].key === drawn[j].key
					? run[(i + 1) * cols + j + 1] + 1
					: Math.max(run[(i + 1) * cols + j], run[i * cols + j + 1]);
	const removed: ArtboardPart[] = [];
	const added: ArtboardPart[] = [];
	let i = 0;
	let j = 0;
	while (i < old.length && j < drawn.length) {
		if (old[i].key === drawn[j].key) {
			i++;
			j++;
		} else if (run[(i + 1) * cols + j] >= run[i * cols + j + 1]) removed.push(old[i++]);
		else added.push(drawn[j++]);
	}
	return { removed: [...removed, ...old.slice(i)], added: [...added, ...drawn.slice(j)] };
}

const apart = (a: Box, b: Box) =>
	Math.max(a.x - (b.x + b.width), b.x - (a.x + a.width)) > near ||
	Math.max(a.y - (b.y + b.height), b.y - (a.y + a.height)) > near;

function union(a: Box, b: Box): Box {
	const x = Math.min(a.x, b.x);
	const y = Math.min(a.y, b.y);
	return {
		x,
		y,
		width: Math.max(a.x + a.width, b.x + b.width) - x,
		height: Math.max(a.y + a.height, b.y + b.height) - y
	};
}

/** Boxes that touch or nearly touch joined into regions of one kind. @pure */
export function mergedRegions(boxes: Box[], kind: ChangedRegion['kind']): ChangedRegion[] {
	const regions: Box[] = [];
	for (const { x, y, width, height } of boxes) {
		let box: Box = { x, y, width, height };
		for (let at = regions.findIndex((r) => !apart(r, box)); at >= 0; ) {
			box = union(regions.splice(at, 1)[0], box);
			at = regions.findIndex((r) => !apart(r, box));
		}
		regions.push(box);
	}
	return regions.map((box) => ({ kind, ...box }));
}

/**
 * Which old texts a changed artboard still shows. A missing text is allowed only when the change
 * names it, or a part of it, in quotes: "Remove the 'Archive' button" lets Archive go.
 * @pure
 */
export function keptTexts(
	old: ArtboardPart[],
	shown: string,
	change: string
): { lacking: string[]; texts: ChangeMeasure['texts'] } {
	const texts = [
		...new Map(old.flatMap((p) => (p.text ? [[plainText(p.text), p.text]] : []))).values()
	];
	const quoted = [...change.matchAll(/["“‘']([^"“”‘’']{2,})["”’']/g)].map((m) => plainText(m[1]));
	const missing = missingTexts(shown, texts);
	const removed = missing.filter((text) => quoted.some((q) => plainText(text).includes(q)));
	return {
		lacking: missing.filter((text) => !removed.includes(text)),
		texts: { kept: texts.length - missing.length, total: texts.length, removed }
	};
}
