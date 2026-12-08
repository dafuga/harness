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
	fontFamily?: string;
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
			...doc.body.querySelectorAll(
				'.status,p[class*="status" i],div[class*="status" i],footer[class*="status" i],.rail,[role="status"],aside[aria-label*="status" i],footer>p'
			)
		].filter(
			(el) =>
				!el.closest(
					'header,nav,.tabbar,.tabs,.card,[class*="card" i],.chips,button,[role="dialog"],article,li,.row,.r,[class*="tile" i]'
				) && clean(el.textContent ?? '').length > 0
		);
		const statusBlocks = rawStatus
			.filter((el) => !rawStatus.some((o) => o !== el && el.contains(o)))
			.map((el) => ({
				text: clean(el.textContent ?? ''),
				top: Math.round(el.getBoundingClientRect().top),
				bottom: Math.round(el.getBoundingClientRect().bottom)
			}));
		const h1 = doc.body.querySelector('h1');
		const contentRoot = doc.body.querySelector('.hub-shell-content > *, main > *, body > div');
		const fontTarget = h1 ?? contentRoot ?? doc.body;
		const fontFamily = clean(globalThis.getComputedStyle(fontTarget).fontFamily ?? '');
		return {
			searchBoxes,
			statusBlocks,
			bodyText: clean(doc.body.innerText ?? ''),
			...(fontFamily ? { fontFamily } : {})
		};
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
		const shellSkip = 'body,main,.app,.hub-frame,.hub-shell-frame,.hub-shell-content';
		const isFlowChild = (c: Element) => {
			const cs = globalThis.getComputedStyle(c);
			const cr = c.getBoundingClientRect();
			const hidden = cs.display === 'none' || cs.visibility === 'hidden';
			const pinned = cs.position === 'absolute' || cs.position === 'fixed';
			return !hidden && !pinned && cr.width > 0 && cr.height > 0;
		};
		const measureTile = ({ el, r }: { el: Element; r: DOMRect }): TileGapSnapshot | null => {
			const st = globalThis.getComputedStyle(el);
			const pad = (parseFloat(st.paddingBottom) || 0) + (parseFloat(st.borderBottomWidth) || 0);
			const kids = [...el.children]
				.filter(isFlowChild)
				.map((c) => c.getBoundingClientRect())
				.sort((a, b) => a.top - b.top);
			if (!kids.length) return null;
			const inner = kids.slice(0, -1).map((k, i) => kids[i + 1].top - k.bottom);
			const worst = Math.max(r.bottom - pad - kids[kids.length - 1].bottom, ...inner);
			if (worst < 80 && (worst < 60 || worst / r.height < 0.35)) return null;
			return {
				tileWidth: Math.round(r.width),
				tileHeight: Math.round(r.height),
				emptyGap: Math.round(worst)
			};
		};
		const readGridTiles = (box: Element) => {
			if (!['grid', 'inline-grid', 'flex'].includes(globalThis.getComputedStyle(box).display))
				return [];
			const tiles = [...box.children]
				.map((el) => ({ el, r: el.getBoundingClientRect() }))
				.filter(({ r }) => r.width >= 80 && r.width <= 520 && r.height >= 60);
			const cols = new Set(tiles.map(({ r }) => Math.round(r.left / 40))).size;
			const ws = tiles.map(({ r }) => r.width);
			const badGrid = tiles.some(({ el }) =>
				globalThis.getComputedStyle(el).display.includes('grid')
			);
			if (tiles.length < 2 || cols < 2 || Math.max(...ws) > Math.min(...ws) * 1.25 || badGrid)
				return [];
			return tiles;
		};
		const boxes = [...globalThis.document.body.querySelectorAll('div,ul,ol,section')].filter(
			(el) => !el.matches(shellSkip) && !el.closest('nav,header,aside,footer')
		);
		return boxes
			.flatMap(readGridTiles)
			.map(measureTile)
			.filter((x): x is TileGapSnapshot => x !== null);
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
			if (tiles.some(({ el }) => globalThis.getComputedStyle(el).display.includes('grid')))
				continue;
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

function findListItemLabels(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
		const containers = [...doc.body.querySelectorAll('ul,ol,.rows,.card')].filter(
			(el) => !el.closest('nav,header,aside')
		);
		let best: string[] = [];
		for (const box of containers) {
			const items = [...box.children].filter((c) => c.matches('li,.row,.r'));
			if (items.length < 2) continue;
			const labels = items
				.map((it) => {
					const lead = it.querySelector(
						'strong,h2,h3,h4,[class*="name" i],[class*="title" i]'
					);
					return clean((lead?.textContent ?? it.textContent ?? '').split('\n')[0] ?? '');
				})
				.filter(Boolean);
			if (labels.length > best.length) best = labels;
		}
		return best;
	});
}

/** Search boxes, non-header status blocks, list layout geometry, tile gaps, narrow tiles, font, and visible text. */
export async function findContentParityExtras(page: Page): Promise<{
	searchBoxes: SearchBoxSnapshot[];
	statusBlocks: StatusBlockSnapshot[];
	lists: ListGeometrySnapshot[];
	tileGaps: TileGapSnapshot[];
	narrowTiles: NarrowTileSnapshot[];
	bodyText: string;
	fontFamily?: string;
	listItemLabels: string[];
}> {
	const [meta, lists, tileGaps, narrowTiles, listItemLabels] = await Promise.all([
		findSearchAndStatus(page),
		findListGeometry(page),
		findTileGaps(page),
		findNarrowTiles(page),
		findListItemLabels(page)
	]);
	return { ...meta, lists, tileGaps, narrowTiles, listItemLabels };
}
