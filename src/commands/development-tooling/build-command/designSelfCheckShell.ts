// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import { findBrandMeta } from './designSelfCheckHeader';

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

const activeClsRe =
	/(?:^|\s)(?:active|current|selected|is-active|is-current|bh-is-active|sidebar-item-current|phone-tab-bar-tab-current|on|a)(?:\s|$)/i;

const isActiveSignal = (item: { cur: boolean; cls: string }) =>
	item.cur || activeClsRe.test(item.cls);

/** Brand name, shared-logo check, sidebar navigation, active item, phone tabs, and overlay detection. */
export async function findShellMeta(page: Page, height: number) {
	const [brandMeta, wide, mobile] = await Promise.all([
		findBrandMeta(page),
		findSidebarNav(page),
		findBottomTabs(page, height)
	]);
	const isOverlay = wide.isOverlay && wide.nav.length === 0 && mobile.tabs.length === 0;
	return {
		...brandMeta,
		navItems: wide.nav.map((x) => x.label),
		activeNavItems: wide.nav.filter(isActiveSignal).map((x) => x.label),
		topNavItems: wide.topNavItems,
		tabItems: mobile.tabs.map((x) => x.label),
		activeTabItems: mobile.tabs.filter(isActiveSignal).map((x) => x.label),
		...(isOverlay ? { isOverlay: true } : {})
	};
}

function findSidebarNav(page: Page) {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
		const labelOf = (el: Element) => {
			const c = el.cloneNode(true) as Element;
			c.querySelectorAll('b,.count,.badge,[class*="badge"],[class*="count"]').forEach((n) =>
				n.remove()
			);
			return clean(c.textContent ?? '').toLowerCase();
		};
		const isCur = (n: Element | null) =>
			n?.getAttribute('aria-current') === 'page' || n?.getAttribute('aria-selected') === 'true';
		const signal = (el: Element) => {
			const li = el.closest('li');
			return {
				label: labelOf(el),
				cls: `${typeof el.className === 'string' ? el.className : ''} ${typeof li?.className === 'string' ? li.className : ''}`,
				cur: Boolean(
					isCur(el) || isCur(li) || el.querySelector('[aria-current="page"],[aria-selected="true"]')
				)
			};
		};
		const raw = [...doc.body.querySelectorAll('aside,nav')].filter((el) => {
			const r = el.getBoundingClientRect();
			return (
				!el.closest('header,.card,[role="dialog"],[aria-modal="true"],.sheet') &&
				r.left <= 48 &&
				r.width <= 360 &&
				r.height >= 200
			);
		});
		const roots = raw.filter((el) => !raw.some((o) => o !== el && o.contains(el)));
		const navSel = 'a,button,.nav,.n,.ni,[class*="sidebar-item"],[class*="nav-item"],li';
		const childSel = 'a,button,li,[class*="nav-item"],[class*="sidebar-item"],.n,.ni';
		const nav = roots
			.flatMap((s) =>
				[...s.querySelectorAll(navSel)].filter((el) => !el.querySelector(childSel)).map(signal)
			)
			.filter((x) => Boolean(x.label));
		const topNavItems = [
			...new Set(
				[...doc.body.querySelectorAll('header nav a,header nav button')]
					.map(labelOf)
					.filter(Boolean)
			)
		];
		const isOverlay =
			Boolean(doc.body.querySelector('[role="dialog"],[aria-modal="true"],.sheet,.bottom-sheet')) &&
			roots.length === 0;
		return { nav, topNavItems, isOverlay };
	});
}

function findBottomTabs(page: Page, height: number) {
	return page.evaluate((artHeight) => {
		const doc = globalThis.document;
		const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
		const labelOf = (el: Element) => {
			const c = el.cloneNode(true) as Element;
			c.querySelectorAll('b,.count,.badge,[class*="badge"],[class*="count"]').forEach((n) =>
				n.remove()
			);
			return clean(c.textContent ?? '').toLowerCase();
		};
		const raw = [...doc.body.querySelectorAll('.tabbar,.tabs,nav')].filter((el) => {
			const r = el.getBoundingClientRect();
			return (
				!el.closest('aside,header,.card,[role="dialog"],[aria-modal="true"],.sheet') &&
				r.bottom >= artHeight - 110 &&
				r.top >= artHeight - 160 &&
				r.height <= 140
			);
		});
		const bars = raw.filter((el) => !raw.some((o) => o !== el && o.contains(el)));
		const tabs = bars
			.flatMap((b) => {
				const links = [...b.querySelectorAll('a,button,.tab,.phone-tab-bar-tab,[role="tab"]')];
				return (links.length ? links : [...b.children]).map((el) => ({
					label: labelOf(el),
					cls: typeof el.className === 'string' ? el.className : '',
					cur:
						el.getAttribute('aria-current') === 'page' ||
						el.getAttribute('aria-selected') === 'true' ||
						Boolean(el.querySelector('[aria-current="page"],[aria-selected="true"]'))
				}));
			})
			.filter((x) => Boolean(x.label));
		return { tabs };
	}, height);
}
