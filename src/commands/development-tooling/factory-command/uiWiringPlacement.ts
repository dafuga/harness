// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { CalloutBox } from './uiWiringViews.types';

function clamp(val: number, min: number, max: number): number {
	return Math.min(Math.max(val, min), max);
}

function hitsBox(cx: number, cy: number, r: number, b: CalloutBox): boolean {
	const nx = clamp(cx, b.x, b.x + b.width);
	const ny = clamp(cy, b.y, b.y + b.height);
	const dx = cx - nx;
	const dy = cy - ny;
	return dx * dx + dy * dy < (r + 1) * (r + 1);
}

function candidatePositions(b: CalloutBox, r: number): Array<[number, number]> {
	const d1 = r + 8;
	const d2 = r * 2.6 + 10;
	const d3 = r * 4.2 + 12;
	const midX = b.x + b.width / 2;
	const midY = b.y + b.height / 2;
	return [
		[b.x + b.width + d1, midY],
		[b.x + b.width + d2, midY],
		[b.x - d1, midY],
		[b.x + b.width - r, b.y + b.height + d1],
		[b.x + r, b.y + b.height + d1],
		[midX, b.y + b.height + d1],
		[b.x + b.width - r, b.y - d1],
		[b.x + r, b.y - d1],
		[midX, b.y - d1],
		[b.x + b.width + d3, midY],
		[b.x - d2, midY],
		[b.x + b.width - r, b.y + b.height + d2],
		[b.x + r, b.y + b.height + d2],
		[b.x + b.width - r, b.y - d2],
		[b.x + r, b.y - d2]
	];
}

export function placeBadge(
	box: CalloutBox,
	obstacles: CalloutBox[],
	placed: Array<{ cx: number; cy: number; r: number }>,
	bounds: { width: number; height: number }
): { cx: number; cy: number; r: number } {
	const r = Math.max(10, Math.min(14, Math.round(bounds.width / 96)));
	const inBounds = (cx: number, cy: number) =>
		cx - r >= 2 && cx + r <= bounds.width - 2 && cy - r >= 2 && cy + r <= bounds.height - 2;
	const hitsPlaced = (cx: number, cy: number) =>
		placed.some((p) => Math.hypot(cx - p.cx, cy - p.cy) < r + p.r + 3);
	const cands = candidatePositions(box, r).filter(([cx, cy]) => inBounds(cx, cy));
	const clean = cands.find(
		([cx, cy]) => !hitsPlaced(cx, cy) && !obstacles.some((b) => hitsBox(cx, cy, r, b))
	);
	if (clean) return { cx: Math.round(clean[0]), cy: Math.round(clean[1]), r };
	const noOwn = cands.find(([cx, cy]) => !hitsPlaced(cx, cy) && !hitsBox(cx, cy, r, box));
	if (noOwn) return { cx: Math.round(noOwn[0]), cy: Math.round(noOwn[1]), r };
	const fallback = cands[0] ?? [
		clamp(box.x + box.width + r + 6, r + 2, Math.max(r + 2, bounds.width - r - 2)),
		clamp(box.y + box.height / 2, r + 2, Math.max(r + 2, bounds.height - r - 2))
	];
	return { cx: Math.round(fallback[0]), cy: Math.round(fallback[1]), r };
}

function collectTextRects(root: Element): CalloutBox[] {
	const doc = root.ownerDocument;
	const view = doc.defaultView!;
	const walker = doc.createTreeWalker(doc.body, view.NodeFilter.SHOW_TEXT);
	const range = doc.createRange();
	const out: CalloutBox[] = [];
	const hidden = (el: Element) => {
		const s = view.getComputedStyle(el);
		return s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0';
	};
	let node: Node | null;
	while ((node = walker.nextNode()) !== null) {
		const parent = node.nodeValue?.trim() ? node.parentElement : null;
		if (!parent || hidden(parent)) continue;
		range.selectNodeContents(node);
		for (const rect of Array.from(range.getClientRects())) {
			if (rect.width < 2 || rect.height < 2) continue;
			out.push({
				x: Math.max(0, Math.round(rect.left + view.scrollX)),
				y: Math.max(0, Math.round(rect.top + view.scrollY)),
				width: Math.max(1, Math.round(rect.width)),
				height: Math.max(1, Math.round(rect.height))
			});
		}
	}
	return out;
}

export async function measureTextObstacles(page: Page): Promise<CalloutBox[]> {
	return page.locator(':root').evaluate(collectTextRects);
}

export function cropObstacles(
	obstacles: CalloutBox[],
	clip: CalloutBox
): CalloutBox[] {
	const out: CalloutBox[] = [];
	for (const b of obstacles) {
		if (
			b.x + b.width <= clip.x ||
			b.x >= clip.x + clip.width ||
			b.y + b.height <= clip.y ||
			b.y >= clip.y + clip.height
		)
			continue;
		out.push({
			x: Math.max(0, b.x - clip.x),
			y: Math.max(0, b.y - clip.y),
			width: b.width,
			height: b.height
		});
	}
	return out;
}
