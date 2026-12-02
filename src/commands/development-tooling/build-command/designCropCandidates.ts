// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import { ExpectedCliError } from '../../../core/errors';
export type CropRect = { x: number; y: number; width: number; height: number };
export async function renderedCropBoxes(page: Page) {
	return page.evaluate(() => {
		const elements = [];
		const ids = new Map<Element, string>();
		const visible = (el: Element) =>
			el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
		for (const [i, el] of Array.from(globalThis.document.body.querySelectorAll('*')).entries()) {
			if (el.parentElement?.closest('svg') || !visible(el)) continue;
			const r = el.getBoundingClientRect(),
				x = Math.max(0, Math.floor(r.left)),
				y = Math.max(0, Math.floor(r.top));
			const width = Math.min(globalThis.innerWidth, Math.ceil(r.right)) - x,
				height = Math.min(globalThis.innerHeight, Math.ceil(r.bottom)) - y;
			if (width <= 0 || height <= 0) continue;
			const id = 'e' + (i + 1);
			ids.set(el, id);
			let parent = el.parentElement;
			const owner = () => {
				while (parent && !ids.has(parent)) parent = parent.parentElement;
				return parent ? ids.get(parent)! : '-';
			};
			const text = Array.from(el.childNodes)
				.filter((n) => n.nodeType === 3)
				.map((n) => n.textContent)
				.join(' ')
				.replace(/\s+/g, ' ')
				.trim()
				.slice(0, 140);
			const label = ['aria-label', 'title', 'placeholder', 'alt']
				.map((k) => el.getAttribute(k))
				.filter(Boolean)
				.join(' ')
				.slice(0, 160);
			const role = el.getAttribute('role') ?? '';
			elements.push({
				id,
				parent: owner(),
				tag: el.tagName.toLowerCase(),
				role,
				label,
				text,
				size: [width, height].map((v) => Math.max(8, Math.round(v / 8) * 8)).join('x'),
				rect: { x, y, width, height }
			});
		}
		return elements;
	});
}
export type Elements = Awaited<ReturnType<typeof renderedCropBoxes>>;
export function elementText(elements: Elements) {
	return [
		'id|parent|tag|role|accessible label|visible text|rough size',
		...elements.map((e) =>
			[e.id, e.parent, e.tag, e.role, e.label, e.text, e.size]
				.map((s) => s.replaceAll('|', '/'))
				.join('|')
		)
	].join('\n');
}
export function elementUnion(elements: Elements, ids: string[]) {
	const boxes = ids.map((id) => elements.find((e) => e.id === id)?.rect);
	if (!ids.length || new Set(ids).size !== ids.length || boxes.some((b) => !b))
		throw new ExpectedCliError('Select distinct IDs from the primary design element inventory.');
	const known = boxes.filter((b): b is CropRect => Boolean(b));
	const x = Math.min(...known.map((r) => r.x)),
		y = Math.min(...known.map((r) => r.y));
	return {
		x,
		y,
		width: Math.max(...known.map((r) => r.x + r.width)) - x,
		height: Math.max(...known.map((r) => r.y + r.height)) - y
	};
}
