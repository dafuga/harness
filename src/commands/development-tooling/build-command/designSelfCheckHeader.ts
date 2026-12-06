// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type {
	BrandLogoStatus,
	IconBadgeSnapshot,
	RawBrandLogo,
	StatusChipSnapshot
} from './designSelfCheckDefects.types';

/** Page heading and non-icon action buttons outside list cards and navigation. */
export function findHeaderMeta(page: Page): Promise<{ heading?: string; actions: string[] }> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const clean = (s: string) => s.replace(/(?:\\[nrt]|[\s\u200b-\u200d\ufeff])+/g, ' ').trim();
		const h1 = doc.body.querySelector('h1');
		const heading = h1 ? clean(h1.textContent ?? '') : undefined;
		const inShell = (el: Element) =>
			Boolean(
				el.closest(
					'nav,aside,footer,.card,.tabbar,.tabs,.chips,.status,.top-icons,.icons,ul,ol,.rows,.entries,[class*="entries"],[role="status"],[role="dialog"],[aria-modal="true"]'
				)
			);
		const isAction = (el: Element) => {
			const cls = typeof el.className === 'string' ? el.className : '';
			const txt = clean(el.textContent ?? '');
			return (
				!inShell(el) &&
				!/\b(?:chip|hchip|pill|badge|more|col-more|icon-btn|ib|round|entry-main)\b/.test(cls) &&
				Boolean(txt) &&
				!/^(?:show|view)\s+\d+\s+more\b/i.test(txt)
			);
		};
		const actions = [
			...new Set(
				[...doc.body.querySelectorAll('button,[role="button"],.btn,.btn-secondary')]
					.filter(isAction)
					.map((el) => clean(el.textContent ?? ''))
			)
		];
		return { ...(heading ? { heading } : {}), actions };
	});
}

/** Status pill chips with whether each sits in the top header bar. */
export function findStatusChips(page: Page): Promise<StatusChipSnapshot[]> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const clean = (s: string) => s.replace(/(?:\\[nrt]|[\s\u200b-\u200d\ufeff])+/g, ' ').trim();
		const h1 = doc.body.querySelector('h1');
		const topWrap = h1?.closest('header,.top,[role="banner"]');
		const topBottom = topWrap
			? topWrap.getBoundingClientRect().bottom
			: (h1?.getBoundingClientRect().bottom ?? 0) + 24;
		const inShell = (el: Element) => Boolean(el.closest('nav,aside,footer,.card,.tabbar,.tabs'));
		const selector =
			'.chips .chip,.chips .hchip,.chips .c,.chips .pill,.chips [class*="chip"],.status .chip,.status .hchip,.status .c,.status .pill,.status [class*="chip"],header .chip,header .hchip,header .pill,header [class*="chip"],.header .chip,.header .pill,.top .chip,.top .pill,.top [class*="chip"]';
		const isChipCls = (cls: string) =>
			/(?:^|\s)(?:(?:[\w-]*-)?chip|hchip|pill|c)(?:\s|$)/i.test(cls) &&
			!/(?:^|\s)(?:btn|icon-btn)(?:\s|$)/i.test(cls);
		const raw = [...doc.body.querySelectorAll(selector)].filter((el) => {
			const cls = typeof el.className === 'string' ? el.className : '';
			const txt = clean(el.textContent ?? '');
			return !inShell(el) && isChipCls(cls) && txt.length > 0 && !/^\d+$/.test(txt);
		});
		return raw
			.filter((el) => !raw.some((other) => other !== el && other.contains(el)))
			.map((el) => ({
				text: clean(el.textContent ?? ''),
				inTopBar:
					Boolean(topWrap?.contains(el)) || el.getBoundingClientRect().bottom <= topBottom + 12
			}));
	});
}

/** Compact icon+count badges in the top header bar (used on phone). */
export function findTopIconBadges(page: Page): Promise<IconBadgeSnapshot[]> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const clean = (s: string) => s.replace(/(?:\\[nrt]|[\s\u200b-\u200d\ufeff])+/g, ' ').trim();
		const h1 = doc.body.querySelector('h1');
		const topWrap = h1?.closest('header,.top,[role="banner"]');
		const topBottom = topWrap
			? topWrap.getBoundingClientRect().bottom
			: (h1?.getBoundingClientRect().bottom ?? 0) + 24;
		const nodes = [...(topWrap ?? doc.body).querySelectorAll('button,a,span')].filter((el) => {
			if (el.closest('nav,aside,footer,.card,.tabbar,.tabs,.chips')) return false;
			const r = el.getBoundingClientRect();
			const txt = clean(el.textContent ?? '');
			const dot =
				txt === '' && Boolean(el.querySelector('.badge,[class*="badge"],.dot,[class*="dot"]'));
			return (
				Boolean(el.querySelector('svg')) &&
				(/^\d{1,3}$/.test(txt) || dot) &&
				r.bottom <= topBottom + 12 &&
				r.width <= 64
			);
		});
		return nodes
			.filter((el) => !nodes.some((other) => other !== el && other.contains(el)))
			.map((el) => {
				const txt = clean(el.textContent ?? '');
				const label = clean(el.getAttribute('aria-label') ?? txt);
				return /^\d{1,3}$/.test(txt) ? { count: Number(txt), label } : { label };
			});
	});
}

/** Non-search text inputs with their labels/placeholders for pairing-form detection. */
export function findCodeInputs(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const clean = (s: string) => s.replace(/(?:\\[nrt]|[\s\u200b-\u200d\ufeff])+/g, ' ').trim();
		const sel =
			'input:not([type="search"]):not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]),textarea,[role="textbox"]';
		return [...doc.body.querySelectorAll(sel)]
			.filter((el) => !el.closest('[role="search"]'))
			.map((el) => {
				const id = el.getAttribute('id');
				const labelFor = id ? doc.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
				const wrapLabel = el.closest('label');
				return clean(
					[
						el.getAttribute('aria-label') ?? '',
						el.getAttribute('placeholder') ?? '',
						el.getAttribute('autocomplete') ?? '',
						labelFor?.textContent ?? '',
						wrapLabel?.textContent ?? ''
					]
						.filter(Boolean)
						.join(' ')
				);
			})
			.filter(Boolean);
	});
}

function classifyBrandLogo(raw: RawBrandLogo): BrandLogoStatus {
	if (raw.hasPseudoGlyph) return 'custom';
	if (raw.hasSvg) {
		if (raw.hasMarkAttr) return 'shared';
		if (raw.hasCustomShapes) return 'custom';
		if (raw.rectCount === 1) return raw.firstRectWidth >= 6 ? 'shared' : 'empty';
		return raw.rectCount > 1 ? 'custom' : 'empty';
	}
	if (raw.hasImg) return 'custom';
	return raw.hasCssMark ? 'shared' : 'missing';
}

/** Brand name and whether its logo matches the shared Harness Hub mark. */
export async function findBrandMeta(page: Page): Promise<{
	brand?: string;
	brandLogo?: BrandLogoStatus;
}> {
	const raw = await page.evaluate((): RawBrandLogo | null => {
		const doc = globalThis.document;
		const clean = (s: string) => s.replace(/(?:\\[nrt]|[\s\u200b-\u200d\ufeff])+/g, ' ').trim();
		const sel = 'aside [class*="brand"],header [class*="brand"],.brand,.sidebar-brand,.bh-brand';
		const candidates = [...doc.body.querySelectorAll(sel)];
		const el =
			candidates.find((n) => {
				const r = n.getBoundingClientRect();
				return r.width > 0 && r.height > 0;
			}) ?? candidates[0];
		if (!el) return null;
		const hasPseudoGlyph = ['::before', '::after'].some((p) => {
			const c = globalThis.getComputedStyle(el, p).content;
			return !['', 'none', 'normal', '""', "''"].includes(c);
		});
		const brand = clean(el.textContent ?? '') || undefined;
		const svg = el.querySelector('svg');
		const rects = svg ? [...svg.querySelectorAll('rect')] : [];
		const cssMarks = [
			...el.querySelectorAll('i,span,[class*="logo"],[class*="mark"],[class*="dot"],[class*="sq"]')
		];
		const hasCssMark = cssMarks.some((n) => {
			const r = n.getBoundingClientRect();
			const bg = globalThis.getComputedStyle(n).backgroundColor;
			return (
				!n.textContent?.trim() &&
				r.width >= 6 &&
				r.height >= 6 &&
				bg !== 'transparent' &&
				bg !== 'rgba(0, 0, 0, 0)'
			);
		});
		return {
			brand,
			hasSvg: Boolean(svg),
			hasMarkAttr: svg?.getAttribute('data-brand-mark') === 'modular-h',
			hasCustomShapes: Boolean(
				svg?.querySelector('path,polygon,polyline,text,line,circle,ellipse')
			),
			rectCount: rects.length,
			firstRectWidth: rects[0]?.getBoundingClientRect().width ?? 0,
			hasImg: Boolean(el.querySelector('img')),
			hasCssMark,
			hasPseudoGlyph
		};
	});
	if (!raw) return {};
	return { brand: raw.brand, brandLogo: classifyBrandLogo(raw) };
}
