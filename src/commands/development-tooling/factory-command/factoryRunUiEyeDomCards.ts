import type { Page } from '@playwright/test';

export async function collectCardMetrics(page: Page, part: string) {
	const rawCards = await page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const txt = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
		const cardSel = 'article,.hx-card,.ny-tile,[data-card]';
		const cardEls = [...(root.matches(cardSel) && vis(root) ? [root] : []), ...Array.from(root.querySelectorAll(cardSel)).filter(vis)];
		return cardEls.map((card) => {
			const cr = card.getBoundingClientRect(), cs = getComputedStyle(card);
			const titleEl = card.querySelector('h1,h2,h3,h4,[data-card-title],.ny-q,.ny-title,[data-title],strong');
			const ctrls = Array.from(card.querySelectorAll('button,a,svg,p,span,h1,h2,h3,h4,div,time,dd,dt,small,strong,li')).map((ctrl) => {
				const ccs = getComputedStyle(ctrl), br = ctrl.getBoundingClientRect();
				const texts = Array.from(ctrl.childNodes)
					.filter((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim().length > 0)
					.map((n) => {
						const range = document.createRange();
						range.selectNodeContents(n);
						const rects = Array.from(range.getClientRects()).map((g) => ({ l: g.left, r: g.right, t: g.top, b: g.bottom, w: g.width, h: g.height }));
						return { text: (n.textContent ?? '').trim().slice(0, 24), rects };
					});
				return {
					tag: ctrl.tagName.toLowerCase(),
					hidden: ccs.display === 'none' || ccs.visibility === 'hidden' || parseFloat(ccs.opacity) <= 0,
					sr: ccs.position === 'absolute' && ctrl.clientWidth <= 1 && ctrl.clientHeight <= 1 && (ccs.overflowX === 'hidden' || ccs.overflowX === 'clip'),
					br: { l: br.left, r: br.right, t: br.top, b: br.bottom, w: br.width, h: br.height },
					texts
				};
			});
			return {
				titleText: titleEl && vis(titleEl) ? txt(titleEl) : '',
				bodyText: txt(card),
				cr: { l: cr.left, r: cr.right, t: cr.top, b: cr.bottom },
				inner: [
					cr.left + (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.paddingLeft) || 0),
					cr.right - (parseFloat(cs.borderRightWidth) || 0) - (parseFloat(cs.paddingRight) || 0),
					cr.top + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.paddingTop) || 0),
					cr.bottom - (parseFloat(cs.borderBottomWidth) || 0) - (parseFloat(cs.paddingBottom) || 0)
				] as [number, number, number, number],
				clipY: (cs.overflowY === 'hidden' || cs.overflowY === 'clip') && card.scrollHeight > card.clientHeight + 2,
				clipX: (cs.overflowX === 'hidden' || cs.overflowX === 'clip') && card.scrollWidth > card.clientWidth + 2,
				ctrls
			};
		});
	}, part);
	return { cards: Array.isArray(rawCards) ? rawCards.map(evaluateCardOverflow) : [] };
}

function evaluateCardOverflow(card: {
	titleText: string;
	bodyText: string;
	cr: { l: number; r: number; t: number; b: number };
	inner: [number, number, number, number];
	clipY: boolean;
	clipX: boolean;
	ctrls: Array<{
		tag: string;
		hidden: boolean;
		sr: boolean;
		br: { l: number; r: number; t: number; b: number; w: number; h: number };
		texts: Array<{ text: string; rects: Array<{ l: number; r: number; t: number; b: number; w: number; h: number }> }>;
	}>;
}) {
	const outsideControls: string[] = [];
	if (card.clipY) outsideControls.push('card-clipped-y');
	if (card.clipX) outsideControls.push('card-clipped-x');
	for (const ctrl of card.ctrls) {
		if (ctrl.hidden || ctrl.sr) continue;
		const { l, r, t, b, w, h } = ctrl.br;
		if (w > 0 && h > 0 && (l < card.cr.l - 2 || r > card.cr.r + 2 || t < card.cr.t - 2 || b > card.cr.b + 2)) {
			outsideControls.push(ctrl.tag);
			continue;
		}
		for (const tn of ctrl.texts) {
			const out = tn.rects.some(
				(g) => g.w > 0 && g.h > 0 && (g.l < card.inner[0] - 1 || g.r > card.inner[1] + 1 || g.t < card.inner[2] - 1 || g.b > card.inner[3] + 1)
			);
			if (out) outsideControls.push(`text("${tn.text}")`);
		}
	}
	return { titleText: card.titleText, bodyText: card.bodyText, outsideControls };
}
