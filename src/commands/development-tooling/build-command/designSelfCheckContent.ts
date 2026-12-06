// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type {
	ListGeometrySnapshot,
	NarrowTileSnapshot,
	SearchBoxSnapshot,
	StatusBlockSnapshot,
	TileGapSnapshot
} from './designSelfCheckDefects.types';

function findSearchAndStatus(page: Page): Promise<{
	searchBoxes: SearchBoxSnapshot[];
	statusBlocks: StatusBlockSnapshot[];
	bodyText: string;
}> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
		const rawSearch = [...doc.body.querySelectorAll('[role="search"],input[type="search"]')];
		const searchBoxes = rawSearch
			.filter((el) => !rawSearch.some((o) => o !== el && el.contains(o)))
			.map((el) => ({
				inCard: Boolean(el.closest('.card,section.card,[class*="feed-card"]')),
				top: Math.round(el.getBoundingClientRect().top)
			}));
		const rawStatus = [
			...doc.body.querySelectorAll('.status,.rail,[role="status"],aside[aria-label*="status" i]')
		].filter((el) => !el.closest('header,nav,.tabbar,.tabs,.card,.chips'));
		const statusBlocks = rawStatus
			.filter((el) => !rawStatus.some((o) => o !== el && o.contains(o)))
			.map((el) => ({
				text: clean(el.textContent ?? ''),
				top: Math.round(el.getBoundingClientRect().top),
				bottom: Math.round(el.getBoundingClientRect().bottom)
			}));
		return { searchBoxes, statusBlocks, bodyText: clean(doc.body.innerText ?? '') };
	});
}

function findListGeometry(page: Page): Promise<ListGeometrySnapshot[]> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const containers = [...doc.body.querySelectorAll('ul,ol,.rows,.card')].filter(
			(el) => !el.closest('nav,header,aside')
		);
		const lists: ListGeometrySnapshot[] = [];
		for (const box of containers) {
			const items = [...box.children].filter((c) => c.matches('li,.row,.r'));
			const rects = items
				.map((it) => it.getBoundingClientRect())
				.filter((r) => r.width > 0 && r.height > 0);
			if (items.length < 2 || rects.length < 2) continue;
			const columns = new Set(rects.map((r) => Math.round(r.left / 40))).size;
			const avgWidth = Math.round(rects.reduce((s, r) => s + r.width, 0) / rects.length);
			const avgHeight = Math.round(rects.reduce((s, r) => s + r.height, 0) / rects.length);
			const hasActionButtons = items.some((it) =>
				Boolean(
					it.querySelector(
						'button:not(.row),.round-btn,.ib,.ic,.ac > *,.row-actions > *,[role="button"],a.btn'
					)
				)
			);
			lists.push({ itemCount: rects.length, columns, avgWidth, avgHeight, hasActionButtons });
		}
		return lists;
	});
}

function findTileGaps(page: Page): Promise<TileGapSnapshot[]> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const shellSkip = 'body,main,.app,.hub-frame,.hub-shell-frame,.hub-shell-content';
		const isFlowChild = (c: Element) => {
			const cs = globalThis.getComputedStyle(c);
			const cr = c.getBoundingClientRect();
			const okPos = cs.position !== 'absolute' && cs.position !== 'fixed';
			return cs.display !== 'none' && cs.visibility !== 'hidden' && okPos && cr.width > 0 && cr.height > 0;
		};
		const measureTile = (el: Element, r: DOMRect): TileGapSnapshot | undefined => {
			const st = globalThis.getComputedStyle(el);
			const pad = (parseFloat(st.paddingBottom) || 0) + (parseFloat(st.borderBottomWidth) || 0);
			const kids = [...el.children]
				.filter(isFlowChild)
				.map((c) => c.getBoundingClientRect())
				.sort((a, b) => a.top - b.top);
			if (!kids.length) return undefined;
			const innerGaps = kids.slice(0, -1).map((k, i) => kids[i + 1].top - k.bottom);
			const worst = Math.max(r.bottom - pad - kids[kids.length - 1].bottom, ...innerGaps);
			if (worst < 80 && (worst < 60 || worst / r.height < 0.35)) return undefined;
			return { tileWidth: Math.round(r.width), tileHeight: Math.round(r.height), emptyGap: Math.round(worst) };
		};
		const readGridTiles = (box: Element) => {
			const disp = globalThis.getComputedStyle(box).display;
			if (disp !== 'grid' && disp !== 'inline-grid' && disp !== 'flex') return [];
			const tiles = [...box.children]
				.map((el) => ({ el, r: el.getBoundingClientRect() }))
				.filter(({ r }) => r.width >= 80 && r.width <= 520 && r.height >= 60);
			const cols = new Set(tiles.map(({ r }) => Math.round(r.left / 40))).size;
			const ws = tiles.map(({ r }) => r.width);
			if (tiles.length < 2 || cols < 2 || Math.max(...ws) > Math.min(...ws) * 1.25) return [];
			if (tiles.some(({ el }) => globalThis.getComputedStyle(el).display.includes('grid'))) return [];
			return tiles;
		};
		const containers = [...doc.body.querySelectorAll('div,ul,ol,section')].filter(
			(el) => !el.matches(shellSkip) && !el.closest('nav,header,aside,footer')
		);
		const gaps: TileGapSnapshot[] = [];
		for (const box of containers) {
			for (const { el, r } of readGridTiles(box)) {
				const hit = measureTile(el, r);
				if (hit) gaps.push(hit);
			}
		}
		return gaps;
	});
}

function findNarrowTiles(page: Page): Promise<NarrowTileSnapshot[]> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const shellSkip = 'body,main,.app,.hub-frame,.hub-shell-frame,.hub-shell-content';
		const containers = [...doc.body.querySelectorAll('div,ul,ol,section')].filter(
			(el) => !el.matches(shellSkip) && !el.closest('nav,header,aside,footer')
		);
		const narrow: NarrowTileSnapshot[] = [];
		for (const box of containers) {
			const disp = globalThis.getComputedStyle(box).display;
			if (disp !== 'grid' && disp !== 'inline-grid' && disp !== 'flex') continue;
			const tiles = [...box.children]
				.map((el) => ({ el, r: el.getBoundingClientRect() }))
				.filter(({ r }) => r.width >= 60 && r.width <= 520 && r.height >= 60);
			const cols = new Set(tiles.map(({ r }) => Math.round(r.left / 40))).size;
			const ws = tiles.map(({ r }) => r.width);
			if (tiles.length < 2 || cols < 2 || Math.max(...ws) > Math.min(...ws) * 1.25) continue;
			if (tiles.some(({ el }) => globalThis.getComputedStyle(el).display.includes('grid'))) continue;
			const minTile = tiles.reduce((a, b) => (a.r.width <= b.r.width ? a : b));
			if (minTile.r.width >= 140) continue;
			narrow.push({
				tileWidth: Math.round(minTile.r.width),
				tileHeight: Math.round(minTile.r.height),
				containerWidth: Math.round(box.getBoundingClientRect().width),
				columns: cols
			});
		}
		return narrow;
	});
}

/** Search boxes, non-header status blocks, list layout geometry, tile gaps, narrow tiles, and visible text. */
export async function findContentParityExtras(page: Page): Promise<{
	searchBoxes: SearchBoxSnapshot[];
	statusBlocks: StatusBlockSnapshot[];
	lists: ListGeometrySnapshot[];
	tileGaps: TileGapSnapshot[];
	narrowTiles: NarrowTileSnapshot[];
	bodyText: string;
}> {
	const [meta, lists, tileGaps, narrowTiles] = await Promise.all([
		findSearchAndStatus(page),
		findListGeometry(page),
		findTileGaps(page),
		findNarrowTiles(page)
	]);
	return { ...meta, lists, tileGaps, narrowTiles };
}
