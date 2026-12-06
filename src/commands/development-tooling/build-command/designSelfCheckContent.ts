// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type {
	ListGeometrySnapshot,
	SearchBoxSnapshot,
	StatusBlockSnapshot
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

/** Search boxes, non-header status blocks, list layout geometry, and visible text. */
export async function findContentParityExtras(page: Page): Promise<{
	searchBoxes: SearchBoxSnapshot[];
	statusBlocks: StatusBlockSnapshot[];
	lists: ListGeometrySnapshot[];
	bodyText: string;
}> {
	const [meta, lists] = await Promise.all([findSearchAndStatus(page), findListGeometry(page)]);
	return { ...meta, lists };
}
