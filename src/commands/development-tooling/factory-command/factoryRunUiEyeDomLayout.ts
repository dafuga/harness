import type { Page } from '@playwright/test';
import type { EyeBox } from './factoryRunUiEyeChecks.types';

async function collectPrimaryHeadingRects(page: Page, part: string) {
	return page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const txt = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
		const toBox = (r: DOMRect) => ({ top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height });
		const firstH1 = Array.from(root.querySelectorAll('h1')).find((el) => vis(el) && txt(el).length > 0);
		const h1Top = firstH1 ? firstH1.getBoundingClientRect().top : -Infinity;
		const blocks = Array.from(root.querySelectorAll('section,article,.hx-card,.ny-tile,.card,[data-card],ul,ol,form,dl'))
			.filter((el) => vis(el) && !el.closest('header,nav') && !(firstH1 && (el.contains(firstH1) || firstH1.contains(el))) && el.getBoundingClientRect().height > 12 && el.getBoundingClientRect().top >= h1Top - 4);
		const firstCard = blocks.filter((el, _i, arr) => !arr.some((o) => o !== el && o.contains(el))).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0] ?? null;
		const leafTops = Array.from(root.querySelectorAll('h1,h2,h3,a,button,p,span,header,nav,article,section,ul,ol'))
			.filter((el) => vis(el) && (txt(el).length > 0 || el.querySelector('svg,img')))
			.map((el) => el.getBoundingClientRect().top);
		return {
			h1Rect: firstH1 ? toBox(firstH1.getBoundingClientRect()) : null,
			firstContentRect: firstCard ? toBox(firstCard.getBoundingClientRect()) : null,
			firstVisibleTopGap: leafTops.length ? Math.round(Math.min(...leafTops) - root.getBoundingClientRect().top) : null
		};
	}, part);
}

async function collectBelowHeadingElements(page: Page, part: string, isShell: boolean) {
	if (isShell) return { headingBottom: null as number | null, below: [] as Array<{ tag: string; box: EyeBox }> };
	return page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const txt = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
		const firstH1 = Array.from(root.querySelectorAll('h1')).find((el) => vis(el) && txt(el).length > 0);
		if (!firstH1) return { headingBottom: null, below: [] };
		const h1r = firstH1.getBoundingClientRect();
		const hBlock = firstH1.closest('header, [data-part="PageHeading"], .ny-head') ?? firstH1;
		const hEls = [firstH1, ...Array.from(hBlock.querySelectorAll('h1,h2,p,span,a,button,strong,small')).filter((el) => vis(el) && txt(el).length > 0)];
		const headingBottom = Math.max(...hEls.map((el) => el.getBoundingClientRect().bottom));
		const belowSel = 'article,.hx-card,.ny-tile,.card,[data-card],ul,ol,.grid,.ny-grid,.hx-notice,.empty,.empty-state,[data-empty],[role="status"],[role="alert"],section,form,dl,table,p,h2,h3,a,button,span,li,dt,dd';
		const below = Array.from(root.querySelectorAll(belowSel))
			.filter((el) => {
				if (!vis(el) || hBlock.contains(el) || el.contains(firstH1) || el.closest('.ex-crumb, .ex-tabs, [role="tablist"], nav')) return false;
				const cs = getComputedStyle(el);
				const bg = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent';
				const bdr = parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0 || parseFloat(cs.borderBottomWidth) > 0;
				const direct = Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim().length > 0);
				return (bg || bdr || direct) && el.getBoundingClientRect().bottom > h1r.top + 1;
			})
			.map((el) => {
				const r = el.getBoundingClientRect();
				const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
				return { tag: `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`, box: { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height } };
			});
		return { headingBottom, below };
	}, part);
}

async function collectPreH1AndGlyphs(page: Page, part: string) {
	return page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const txt = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
		const firstH1 = Array.from(root.querySelectorAll('h1')).find((el) => vis(el) && txt(el).length > 0);
		if (!firstH1) return { preRects: [], h1Top: null, h1Box: null, glyphRects: [] };
		const h1r = firstH1.getBoundingClientRect();
		const preRects = Array.from(root.querySelectorAll('a,button,p,div,header,nav,span'))
			.filter((el) => vis(el) && !el.contains(firstH1) && !firstH1.contains(el) && el.getBoundingClientRect().bottom <= h1r.top + 2 && txt(el).length > 0)
			.filter((el, _i, arr) => !arr.some((o) => o !== el && o.contains(el)))
			.map((el) => ({ top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom }));
		const glyphRects: Array<{ left: number; right: number; top: number; bottom: number }> = [];
		let anc: Element | null = firstH1.parentElement;
		for (let d = 0; d < 3 && anc && anc !== root && root.contains(anc); d++) {
			const acs = getComputedStyle(anc);
			if ((acs.display.includes('flex') && !acs.flexDirection.startsWith('column')) || acs.display.includes('grid')) {
				for (const g of Array.from(anc.querySelectorAll('svg, img, .ny-glyph, .ny-avatar, [class*="glyph"], [class*="avatar"], [class*="mark"]')).filter((x) => vis(x) && !firstH1.contains(x))) {
					const gr = g.getBoundingClientRect();
					glyphRects.push({ left: gr.left, right: gr.right, top: gr.top, bottom: gr.bottom });
				}
				if (glyphRects.length) break;
			}
			anc = anc.parentElement;
		}
		return { preRects, h1Top: h1r.top, h1Box: { left: h1r.left, top: h1r.top, bottom: h1r.bottom }, glyphRects };
	}, part);
}

function computePreH1Metrics(preData: Awaited<ReturnType<typeof collectPreH1AndGlyphs>>) {
	const sortedPre = [...(preData?.preRects ?? [])].sort((a, b) => a.top - b.top);
	let maxPreH1Gap = 0;
	for (let i = 1; i < sortedPre.length; i += 1) maxPreH1Gap = Math.max(maxPreH1Gap, Math.round(sortedPre[i].top - sortedPre[i - 1].bottom));
	if (sortedPre.length && preData?.h1Top != null) maxPreH1Gap = Math.max(maxPreH1Gap, Math.round(preData.h1Top - sortedPre[sortedPre.length - 1].bottom));
	let headingRowLeft: number | null = null;
	if (preData?.h1Box) {
		for (const gr of preData.glyphRects ?? []) {
			if (gr.left < preData.h1Box.left - 4 && gr.right <= preData.h1Box.left + 20 && gr.bottom > preData.h1Box.top - 16 && gr.top < preData.h1Box.bottom + 16) {
				headingRowLeft = Math.min(headingRowLeft ?? gr.left, gr.left);
			}
		}
	}
	return { maxPreH1Gap, headingRowLeft };
}

export async function collectHeadingAndGapMetrics(page: Page, part: string, isShell: boolean) {
	const [primary, belowData, preData] = await Promise.all([
		collectPrimaryHeadingRects(page, part),
		collectBelowHeadingElements(page, part, isShell),
		collectPreH1AndGlyphs(page, part)
	]);
	const sortedBelow = [...(belowData?.below ?? [])].sort((a, b) => a.box.top - b.box.top);
	const h1r = primary?.h1Rect ?? null;
	const hit = h1r
		? sortedBelow.find((item) => Math.min(item.box.right, h1r.right) - Math.max(item.box.left, h1r.left) > 2 && item.box.top < h1r.bottom - 1)
		: undefined;
	const headingBottom = belowData?.headingBottom ?? null;
	const firstBelow = headingBottom !== null ? sortedBelow.find((item) => item.box.top >= headingBottom - 2) : undefined;
	const { maxPreH1Gap, headingRowLeft } = computePreH1Metrics(preData);
	return {
		h1Rect: h1r,
		headingRowLeft,
		firstContentRect: primary?.firstContentRect ?? null,
		titleToContentGap: firstBelow && headingBottom !== null ? Math.round(firstBelow.box.top - headingBottom) : null,
		h1OverlapElement: hit?.tag ?? null,
		firstVisibleTopGap: primary?.firstVisibleTopGap ?? null,
		maxPreH1Gap
	};
}
