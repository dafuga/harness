// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { CardSnapshot, SidebarBox } from './designSelfCheckDefects.types';

/** Visible designer or explanatory notes drawn inside the page frame. */
export function findDesignerNotes(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
		const spec =
			/\b(?:designer|design)\s+note\b|\bopens\s+(?:the|a|an)\s+(?:detail\s+)?(?:dialog|modal|sheet|chat|drawer|panel)\b|\bscrolls\s+when\b|\blonger\s+than\s+the\s+page\b|\bno\s+show\s+\d+\s+more\b|\btouch\s+target|\bpage\s+frame\b|\bfull\s+artboard\s+height\b/i;
		const mech = /\b(?:opens|dialog|modal|scroll|artboard|drawer|panel)\b/i;
		const visible = (el: Element) => {
			const s = globalThis.getComputedStyle(el);
			return (
				!el.closest('svg') && s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0'
			);
		};
		const noteBox = (el: Element, text: string) => {
			const s = globalThis.getComputedStyle(el);
			const bar = parseFloat(s.borderLeftWidth) >= 2 && s.borderLeftStyle !== 'none';
			const cls = typeof el.className === 'string' ? el.className : '';
			const marked = /\b(?:note|designer-note|annotation)\b/i.test(cls) || bar;
			return spec.test(text) || (marked && text.length >= 45 && mech.test(text));
		};
		const textOf = (el: Element) => clean((el as HTMLElement).innerText ?? el.textContent ?? '');
		const hits = [
			...globalThis.document.body.querySelectorAll(
				'p,div,span,aside,footer,small,figcaption,blockquote'
			)
		].filter((el) => visible(el) && noteBox(el, textOf(el)));
		const inner = hits.filter((el) => !hits.some((other) => other !== el && el.contains(other)));
		return [...new Set(inner.map((el) => textOf(el).slice(0, 120)))];
	});
}

/** Outermost painted vertical navigation sidebar on the left edge, if one exists. */
export function findSidebar(page: Page): Promise<SidebarBox | undefined> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const clear = new Set(['rgba(0, 0, 0, 0)', 'transparent']);
		const isSidebar = (el: Element) => {
			const s = globalThis.getComputedStyle(el);
			const r = el.getBoundingClientRect();
			const edged = parseFloat(s.borderRightWidth) > 0 && s.borderRightStyle !== 'none';
			const painted = !clear.has(s.backgroundColor) || edged;
			const checks = [
				s.display !== 'none',
				s.visibility !== 'hidden',
				painted,
				r.left <= 24,
				r.top <= 24,
				r.width >= 120,
				r.width <= 360,
				r.height >= 200,
				r.height > r.width
			];
			return checks.every(Boolean);
		};
		const cands = [
			...doc.body.querySelectorAll('aside,nav,[class*="side"],[role="navigation"]')
		].filter(isSidebar);
		const outer = cands.filter((el) => !cands.some((other) => other !== el && other.contains(el)));
		if (!outer.length) return undefined;
		const best = outer
			.map((el) => el.getBoundingClientRect())
			.sort((a, b) => b.height - a.height)[0];
		return {
			top: Math.round(best.top),
			bottom: Math.round(best.bottom),
			height: Math.round(best.height)
		};
	});
}

function parseCardHeader(headText: string, labelText: string, countText: string) {
	const stripCount = (s: string) =>
		countText && s.endsWith(countText) ? s.slice(0, s.length - countText.length).trim() : s;
	const raw = labelText ? stripCount(labelText) : stripCount(headText);
	const isDateHeading =
		!countText &&
		(/\b(?:mon|tue|wed|thu|fri|sat|sun)\s+\d{1,2}(?:\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))?\b/i.test(
			headText
		) ||
			/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\s+\d{1,2}\b/i.test(headText));
	if (isDateHeading) return { title: headText.trim(), declaredTotal: undefined };
	const title = countText ? raw.trim() : raw.replace(/\s+\d[\s\S]*$/, '').trim();
	const num = /\b(\d+)\b/.exec(countText || headText.slice(title.length));
	return { title, declaredTotal: num ? Number(num[1]) : undefined };
}

function findCardsInPage() {
	const doc = globalThis.document;
	const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
	const rowQuery = 'ul>li,ol>li,.row,.r';
	const isCardNode = (el: Element) => {
		if (el.tagName === 'SECTION' || el.tagName === 'ARTICLE') return true;
		const cls = typeof el.className === 'string' ? el.className : '';
		return /(?:^|\s)(?:[\w-]*-)?card(?:\s|$)/i.test(cls);
	};
	const scope =
		[...doc.body.querySelectorAll('[role="dialog"],[aria-modal="true"]')].find((el) => {
			const s = globalThis.getComputedStyle(el);
			return (
				s.display !== 'none' && s.visibility !== 'hidden' && el.getBoundingClientRect().width > 0
			);
		}) ?? doc.body;
	const rawCards = [...scope.querySelectorAll('section,article,.card,[class*="card"]')].filter(
		(el) => !el.closest('nav,aside,header,footer') && isCardNode(el) && el.querySelector(rowQuery)
	);
	const cards = rawCards.filter((el) => !rawCards.some((o) => o !== el && el.contains(o)));
	const text = (el: Element | null | undefined) => clean(el?.textContent ?? '');
	const rowText = (row: Element) => {
		const el = row.querySelector('.row-title,.row-name,.name,.t>strong,.t>b,.t,strong,b,p') ?? row;
		return clean(((el as HTMLElement).innerText ?? el.textContent ?? '').split('\n')[0] ?? '');
	};
	return cards.map((card) => {
		const head = card.querySelector('h2,h3,h4,.card-head,.card-h,.chead,.ch,.card-title,header');
		const allRows = [...card.querySelectorAll(rowQuery)].filter((r) => !r.closest('.more,button'));
		const rows = allRows.filter((r) => !allRows.some((o) => o !== r && o.contains(r))).map(rowText);
		const moreEl = [...card.querySelectorAll('button,a,[role="button"],.more')].find((el) =>
			/\b(?:show|view)\s+\d+\s+more\b/i.test(text(el))
		);
		const more = /\b(?:show|view)\s+(\d+)\s+more\b/i.exec(text(moreEl));
		const countEl = [
			...(head?.querySelectorAll('span,small,.count,[class*="count"],[class*="badge"]') ?? [])
		].find((el) => /^\(?\d/.test(text(el)));
		return {
			headText: text(head),
			labelText: text(head?.querySelector('h2,h3,h4,b,strong')),
			countText: text(countEl),
			rows,
			moreCount: more ? Number(more[1]) : undefined
		};
	});
}

/** List cards with their group heading, declared total, row titles and "Show N more" count. */
export async function findCards(page: Page): Promise<CardSnapshot[]> {
	const raw = await page.evaluate(findCardsInPage);
	return raw.map(({ headText, labelText, countText, rows, moreCount }) => ({
		...parseCardHeader(headText, labelText, countText),
		rows,
		...(moreCount !== undefined ? { moreCount } : {})
	}));
}
