import type { Locator } from '@playwright/test';
import type { PreviewBoundsOptions } from './measurePreviewBounds.types';

/** Measure the rendered component roots, retaining dialogs and excluding unused lightbox canvas. */
export async function measurePreviewBounds(target: Locator, options: PreviewBoundsOptions) {
	const tooltips = options.includeUsageTooltip
		? ['button.verification', '[role="tooltip"], .reason[role="status"]']
		: [];
	const { rects, x, y, width, height } = await target.evaluate(captureBounds, {
		...options,
		tooltips
	});
	if (!rects.length) throw new Error('The component has no rendered capture bounds.');
	const start = (v: number, s: number) => Math.max(0, Math.floor(v + s) - options.edge);
	const end = (limit: number, v: number, s: number) =>
		Math.min(limit, Math.ceil(v + s) + options.edge);
	const left = start(Math.min(...rects.map((b) => b[0])), x);
	const top = start(Math.min(...rects.map((b) => b[1])), y);
	const right = end(width, Math.max(...rects.map((b) => b[2])), x);
	const bottom = end(height, Math.max(...rects.map((b) => b[3])), y);
	return { x: left, y: top, width: right - left, height: bottom - top };
}

function captureBounds(node: Element, settings: PreviewBoundsOptions & { tooltips: string[] }) {
	const boxes: DOMRect[] = [];
	const clipModes = new Set(['hidden', 'clip', 'scroll', 'auto']);
	const hidden = new Set(['d:none', 'v:hidden']);
	function clippedBox(element: Element): DOMRect {
		let { left, top, right, bottom } = element.getBoundingClientRect();
		for (let p = element.parentElement; p; p = p.parentElement) {
			const s = getComputedStyle(p);
			if (s.display === 'contents') continue;
			const b = p.getBoundingClientRect();
			if (clipModes.has(s.overflowX))
				[left, right] = [Math.max(left, b.left), Math.min(right, b.right)];
			if (clipModes.has(s.overflowY))
				[top, bottom] = [Math.max(top, b.top), Math.min(bottom, b.bottom)];
		}
		return new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
	}
	function collect(element: Element) {
		const { display, visibility } = getComputedStyle(element);
		if ([`d:${display}`, `v:${visibility}`].some((tag) => hidden.has(tag))) return;
		if (display === 'contents') {
			Array.from(element.children).forEach(collect);
			return;
		}
		const box = clippedBox(element);
		if (box.width * box.height > 0) boxes.push(box);
		else Array.from(element.children).forEach(collect);
	}
	let roots: Element[] = [...node.children];
	if (settings.cropLightbox && node.matches('.lightbox'))
		roots = [
			...node.querySelectorAll('.viewer-header, .viewer-images img, .viewer-images figcaption')
		];
	else if (settings.captureElement) roots = [node];
	roots.forEach(collect);
	node.querySelectorAll('dialog[open], [role="dialog"]').forEach(collect);
	settings.tooltips
		.map((sel) => node.querySelector(sel))
		.filter(Boolean)
		.forEach((m) => collect(m!));
	return {
		rects: boxes.map((b) => [b.left, b.top, b.right, b.bottom] as const),
		x: scrollX,
		y: scrollY,
		width: document.documentElement.scrollWidth,
		height: document.documentElement.scrollHeight
	};
}
