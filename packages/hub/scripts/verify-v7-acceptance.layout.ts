import type { Page } from '@playwright/test';
import {
	checkDisabledButtonsHaveReason,
	type AcceptanceFailure,
	type VisibleButtonAudit
} from './verify-v7-acceptance.helpers';
import { auditViewportGlyphs } from './verify-v7-acceptance.glyphs';
import type { ViewportSpec } from './verify-v7-acceptance.types';

const CHROME_OVERLAP_SELECTORS = [
	'header.topbar a[href]',
	'header.topbar button',
	'header.topbar [role="button"]',
	'.v7-topbar-feedback button',
	'.v7-topbar-feedback a[href]',
	'.v7-topbar-feedback [role="button"]',
	'nav.tabbar a[href]',
	'nav.tabbar button',
	'nav.tabbar [role="button"]',
	'#chief-btn',
	'button.chief-btn'
].join(', ');

export async function checkChromeClickableOverlap(
	page: Page,
	route: string,
	vp: ViewportSpec
): Promise<AcceptanceFailure[]> {
	await page.setViewportSize({ width: vp.width, height: vp.height });
	await page.waitForTimeout(80);
	const overlaps = await page.evaluate((selector) => {
		const seen = new Set<Element>();
		const items: Array<{ el: Element; label: string; rect: DOMRect }> = [];
		const addEl = (el: Element) => {
			if (seen.has(el)) return;
			seen.add(el);
			const cs = getComputedStyle(el);
			if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0) return;
			const rect = el.getBoundingClientRect();
			if (rect.width < 4 || rect.height < 4) return;
			const label = (el.getAttribute('aria-label') || el.textContent || el.id || el.tagName)
				.replace(/\s+/g, ' ')
				.trim()
				.slice(0, 32);
			items.push({ el, label, rect });
		};
		for (const el of document.querySelectorAll(selector)) addEl(el);
		// Also include any visible clickable inside a fixed/sticky container (catches any new shell/floating widget).
		for (const el of document.querySelectorAll('a[href], button, [role="button"]')) {
			if (seen.has(el)) continue;
			let cur: Element | null = el;
			let isFixedOrSticky = false;
			while (cur && cur !== document.body) {
				const pos = getComputedStyle(cur).position;
				if (pos === 'fixed' || pos === 'sticky') {
					isFixedOrSticky = true;
					break;
				}
				cur = cur.parentElement;
			}
			if (isFixedOrSticky) addEl(el);
		}
		const hits: string[] = [];
		for (let i = 0; i < items.length; i += 1) {
			for (let j = i + 1; j < items.length; j += 1) {
				const a = items[i]!;
				const b = items[j]!;
				if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
				const ox = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
				const oy = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
				if (ox >= 2 && oy >= 2) {
					hits.push(
						`"${a.label}" [${Math.round(a.rect.left)}..${Math.round(a.rect.right)}] overlaps "${b.label}" [${Math.round(b.rect.left)}..${Math.round(b.rect.right)}] by ${Math.round(ox)}x${Math.round(oy)}px`
					);
				}
			}
		}
		return hits;
	}, CHROME_OVERLAP_SELECTORS);
	return overlaps.map((detail) => ({
		check: 'chrome-clickable-overlap',
		route,
		viewport: `${vp.name}(${vp.width}x${vp.height})`,
		owner: 'hub-neon-builder',
		detail
	}));
}

export async function checkGalleryImagesFitShotBox(
	page: Page,
	route: string,
	vp: ViewportSpec
): Promise<AcceptanceFailure[]> {
	const issues = await page.evaluate(() => {
		const out: string[] = [];
		for (const shot of Array.from(document.querySelectorAll('.ex-gallery-shot'))) {
			const img = shot.querySelector('img') as HTMLImageElement | null;
			if (!img) continue;
			const sr = shot.getBoundingClientRect();
			const ir = img.getBoundingClientRect();
			if (sr.width < 10 || sr.height < 10) continue;
			if (img.naturalWidth === 0 || img.naturalHeight === 0) {
				out.push(`Gallery img failed to load: ${img.getAttribute('src') ?? '(no src)'}`);
				continue;
			}
			const outside =
				ir.left < sr.left - 1.5 ||
				ir.right > sr.right + 1.5 ||
				ir.top < sr.top - 1.5 ||
				ir.bottom > sr.bottom + 1.5;
			if (outside) {
				out.push(
					`Gallery img [${Math.round(ir.left)},${Math.round(ir.top)}..${Math.round(ir.right)},${Math.round(ir.bottom)}] overflows .ex-gallery-shot [${Math.round(sr.left)},${Math.round(sr.top)}..${Math.round(sr.right)},${Math.round(sr.bottom)}] (${img.getAttribute('src') ?? ''})`
				);
			}
		}
		return out;
	});
	return issues.map((detail) => ({
		check: 'gallery-img-fits-shot',
		route,
		viewport: `${vp.name}(${vp.width}x${vp.height})`,
		owner: 'hub-neon-builder',
		detail
	}));
}

export async function waitForPageImages(page: Page): Promise<void> {
	await page.evaluate(async () => {
		const imgs = Array.from(document.querySelectorAll('img'));
		for (const img of imgs) {
			if (img.loading === 'lazy') img.loading = 'eager';
		}
		await Promise.all(
			imgs.map((img) =>
				img.complete
					? img.decode?.().catch(() => undefined)
					: new Promise<void>((resolve) => {
							const done = () => resolve();
							img.addEventListener('load', done, { once: true });
							img.addEventListener('error', done, { once: true });
							setTimeout(done, 2500);
						})
			)
		);
	});
}

async function auditViewportBoxesAndButtons(page: Page) {
	return page.evaluate(() => {
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const txt = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
		const pageRoot = document.querySelector('[data-v7-page]');
		let titleGapPx: number | null = null;
		const head = pageRoot?.querySelector('[data-part="PageHeading"], header, h1') ?? null;
		const content = pageRoot?.querySelector('ul, ol, article, [data-part$="Card"], .grid, .list, .cards, .card') ?? null;
		if (head && content && vis(head) && vis(content) && !head.contains(content)) {
			const hr = head.getBoundingClientRect();
			const cr = content.getBoundingClientRect();
			if (cr.top >= hr.bottom - 4) titleGapPx = Math.round(cr.top - hr.bottom);
		}
		const clipped: string[] = [];
		for (const el of Array.from(document.querySelectorAll('span,p,h1,h2,h3,h4,a,button,div,li')).filter(vis)) {
			const cs = getComputedStyle(el);
			const t = txt(el);
			const clip = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
			const srOnly = cs.position === 'absolute' && el.clientWidth <= 1 && el.clientHeight <= 1 && clip;
			if (!srOnly && t && clip && el.scrollWidth > el.clientWidth + 2) {
				clipped.push(`${t.slice(0, 32)} (${Math.round(el.scrollWidth)}>${Math.round(el.clientWidth)})`);
			}
		}
		const buttons: VisibleButtonAudit[] = Array.from(document.querySelectorAll('button'))
			.filter(vis)
			.map((el) => {
				const describedId = el.getAttribute('aria-describedby') ?? '';
				const describedText = describedId ? txt(document.getElementById(describedId) ?? el) : '';
				const reason = (el.getAttribute('title') ?? el.getAttribute('aria-label') ?? el.getAttribute('data-disabled-reason') ?? describedText).trim();
				return { text: txt(el), id: el.id, disabled: (el as HTMLButtonElement).disabled, reason };
			});
		return {
			scrollOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
			scrollWidth: document.documentElement.scrollWidth,
			innerWidth: window.innerWidth,
			clipped,
			titleGapPx,
			buttons
		};
	});
}

export async function checkViewportLayoutAndButtons(
	page: Page,
	route: string,
	vp: ViewportSpec
): Promise<AcceptanceFailure[]> {
	await page.setViewportSize({ width: vp.width, height: vp.height });
	await page.waitForTimeout(150);
	const glyphs = await auditViewportGlyphs(page);
	const boxes = await auditViewportBoxesAndButtons(page);
	const clipped = [...glyphs.clipped, ...boxes.clipped].slice(0, 4);
	const label = `${vp.name}(${vp.width}x${vp.height})`;
	const failures: AcceptanceFailure[] = [];
	const push = (check: string, detail: string) =>
		failures.push({ check, route, viewport: label, owner: 'hub-neon-code', detail });
	if (boxes.scrollOverflow) push('no-horizontal-scroll', `Horizontal scroll detected (${boxes.scrollWidth}px > ${boxes.innerWidth}px)`);
	if (clipped.length) push('no-cutoff-content', `Cut-off text: ${clipped.join(', ')}`);
	if (glyphs.narrowText.length) push('no-narrow-vertical-text', `Narrow vertical text wrap: ${glyphs.narrowText.slice(0, 4).join(', ')}`);
	if (glyphs.overlappingText.length) push('no-overlapping-text', `Overlapping painted text: ${glyphs.overlappingText.slice(0, 3).join(', ')}`);
	if (glyphs.rawIso.length) push('no-raw-iso-timestamp', `Raw ISO timestamp rendered: ${glyphs.rawIso.join(', ')}`);
	if (boxes.titleGapPx !== null && boxes.titleGapPx < 8) {
		push('title-content-gap', `Title touches content below (gap=${boxes.titleGapPx}px < 8px)`);
	}
	failures.push(...checkDisabledButtonsHaveReason(route, label, boxes.buttons));
	return failures;
}
