// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type {
	ListGeometrySnapshot,
	SearchBoxSnapshot,
	StatusBlockSnapshot
} from './designSelfCheckDefects.types';

/** Measure painted background, PNG average luminance (0-255), and whether the page is dark-only. */
export async function measureRenderLuma(
	page: Page,
	pngBytes: Buffer
): Promise<{ bgLuma: number; imgLuma: number; darkOnly?: boolean }> {
	return page.evaluate(async (pngB64) => {
		const doc = globalThis.document;
		const parseRgb = (css: string) => {
			const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(css);
			if (!m || m[4] === '0') return undefined;
			return 0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3]);
		};
		const targets = [
			doc.querySelector('.app,.hub-frame,.artboard,.phone,main'),
			doc.body,
			doc.documentElement
		];
		let bgLuma = 255;
		for (const el of targets) {
			if (!el) continue;
			const l = parseRgb(globalThis.getComputedStyle(el).backgroundColor);
			if (l !== undefined) {
				bgLuma = Math.round(l);
				break;
			}
		}
		const rootScheme = globalThis.getComputedStyle(doc.documentElement).colorScheme;
		const bodyScheme = doc.body ? globalThis.getComputedStyle(doc.body).colorScheme : '';
		const hasThemeRules = [...doc.styleSheets].some((sheet) => {
			try {
				return [...sheet.cssRules].some((r) =>
					/data-theme/i.test((r as CSSStyleRule).selectorText ?? '')
				);
			} catch {
				return false;
			}
		});
		const darkOnly = (rootScheme === 'dark' || bodyScheme === 'dark') && !hasThemeRules;
		const img = new globalThis.Image();
		img.src = 'data:image/png;base64,' + pngB64;
		await img.decode();
		const ctx = new globalThis.OffscreenCanvas(16, 16).getContext('2d')!;
		ctx.drawImage(img, 0, 0, 16, 16);
		const d = ctx.getImageData(0, 0, 16, 16).data;
		let sum = 0;
		for (let i = 0; i < d.length; i += 4)
			sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
		return {
			bgLuma,
			imgLuma: Math.round(sum / (d.length / 4)),
			...(darkOnly ? { darkOnly: true } : {})
		};
	}, pngBytes.toString('base64'));
}

/** Brand name, sidebar navigation, header top-nav, phone bottom tabs, and overlay detection. */
export async function findShellMeta(
	page: Page,
	height: number
): Promise<{
	brand?: string;
	navItems: string[];
	topNavItems: string[];
	tabItems: string[];
	isOverlay?: boolean;
}> {
	const [wide, mobile] = await Promise.all([
		findSidebarAndTopNav(page),
		findBottomTabs(page, height)
	]);
	const isOverlay = wide.isOverlay && wide.navItems.length === 0 && mobile.tabItems.length === 0;
	return {
		...(wide.brand ? { brand: wide.brand } : {}),
		navItems: wide.navItems,
		topNavItems: wide.topNavItems,
		tabItems: mobile.tabItems,
		...(isOverlay ? { isOverlay: true } : {})
	};
}

function findSidebarAndTopNav(page: Page) {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
		const labelOf = (el: Element) => {
			const clone = el.cloneNode(true) as Element;
			for (const b of clone.querySelectorAll('b,.count,.badge,[class*="badge"],[class*="count"]'))
				b.remove();
			return clean(clone.textContent ?? '').toLowerCase();
		};
		const sideBrand = doc.body.querySelector('aside .brand,aside .sidebar-brand');
		const brandEl = sideBrand ?? doc.body.querySelector('header .brand,.brand');
		const brand = brandEl ? clean(brandEl.textContent ?? '') : undefined;
		const overlaySel =
			'[role="dialog"],[aria-modal="true"],.dialog,.modal,.sheet,[class*="sheet"],.drawer';
		const sideRoots = [...doc.body.querySelectorAll('aside,nav')].filter((el) => {
			if (el.closest('header,.card,' + overlaySel)) return false;
			const r = el.getBoundingClientRect();
			return r.left <= 48 && r.width <= 360 && r.height >= 200;
		});
		const navSel = 'a,button,.nav,.n,.ni,[class*="sidebar-item"],[class*="nav-item"],li';
		const navItems = [
			...new Set(
				sideRoots
					.flatMap((s) =>
						[...s.querySelectorAll(navSel)]
							.filter(
								(el) => !el.querySelector('a,button,li,[class*="nav-item"],[class*="sidebar-item"]')
							)
							.map(labelOf)
					)
					.filter(Boolean)
			)
		];
		const topNavItems = [
			...new Set(
				[...doc.body.querySelectorAll('header nav a,header nav button')]
					.map(labelOf)
					.filter(Boolean)
			)
		];
		const isOverlay =
			Boolean(doc.body.querySelector('[role="dialog"],[aria-modal="true"],.sheet,.bottom-sheet')) &&
			sideRoots.length === 0;
		return { ...(brand ? { brand } : {}), navItems, topNavItems, isOverlay };
	});
}

function findBottomTabs(page: Page, height: number) {
	return page.evaluate((artHeight) => {
		const doc = globalThis.document;
		const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
		const labelOf = (el: Element) => {
			const clone = el.cloneNode(true) as Element;
			for (const b of clone.querySelectorAll('b,.count,.badge,[class*="badge"],[class*="count"]'))
				b.remove();
			return clean(clone.textContent ?? '').toLowerCase();
		};
		const overlaySel =
			'[role="dialog"],[aria-modal="true"],.dialog,.modal,.sheet,[class*="sheet"],.drawer';
		const bottomBars = [...doc.body.querySelectorAll('.tabbar,.tabs,nav')].filter((el) => {
			if (el.closest('aside,header,.card,' + overlaySel)) return false;
			const r = el.getBoundingClientRect();
			return r.bottom >= artHeight - 110 && r.top >= artHeight - 160 && r.height <= 140;
		});
		const tabItems = [
			...new Set(
				bottomBars
					.flatMap((b) => {
						const links = [...b.querySelectorAll('a,button,.tab,[role="tab"]')];
						return (links.length ? links : [...b.children]).map(labelOf);
					})
					.filter(Boolean)
			)
		];
		return { tabItems };
	}, height);
}

/** Search boxes, non-header status blocks, list layout geometry, and visible text. */
export function findContentParityExtras(page: Page): Promise<{
	searchBoxes: SearchBoxSnapshot[];
	statusBlocks: StatusBlockSnapshot[];
	lists: ListGeometrySnapshot[];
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
		const containers = [...doc.body.querySelectorAll('ul,ol,.rows,.card')].filter(
			(el) => !el.closest('nav,header,aside')
		);
		const lists: ListGeometrySnapshot[] = [];
		for (const box of containers) {
			const items = [...box.children].filter((c) => c.matches('li,.row,.r'));
			const rects = items
				.map((it) => it.getBoundingClientRect())
				.filter((r) => r.width > 0 && r.height > 0);
			if (items.length < 3 || rects.length < 3) continue;
			const columns = new Set(rects.map((r) => Math.round(r.left / 40))).size;
			const avgWidth = Math.round(rects.reduce((s, r) => s + r.width, 0) / rects.length);
			const avgHeight = Math.round(rects.reduce((s, r) => s + r.height, 0) / rects.length);
			const hasActionButtons = items.some(
				(it) =>
					it.querySelectorAll(
						'button:not(.row),.round-btn,.ib,.ic,.ac > *,.row-actions > *,[role="button"],a.btn'
					).length >= 1
			);
			lists.push({ itemCount: rects.length, columns, avgWidth, avgHeight, hasActionButtons });
		}
		return { searchBoxes, statusBlocks, lists, bodyText: clean(doc.body.innerText ?? '') };
	});
}
