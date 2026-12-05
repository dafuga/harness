// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type {
	CardSnapshot,
	IconBadgeSnapshot,
	SidebarBox,
	StatusChipSnapshot
} from './designSelfCheckDefects.types';

/** Visible designer or explanatory notes drawn inside the page frame. */
export function findDesignerNotes(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
		const spec =
			/\b(?:designer|design)\s+note\b|\bopens\s+(?:the|a|an)\s+(?:detail\s+)?(?:dialog|modal|sheet|chat|drawer|panel)\b|\bscrolls\s+when\b|\blonger\s+than\s+the\s+page\b|\b(?:all|every)\s+[a-z]+\s+(?:are|is)\s+shown\b|\bno\s+show\s+\d+\s+more\b|\btouch\s+target|\bpage\s+frame\b|\bfull\s+artboard\s+height\b/i;
		const mech = /\b(?:opens|dialog|modal|scroll|click|tap|shown|artboard)\b/i;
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
			const marked = /\b(?:note|designer-note|annotation|callout)\b/i.test(cls) || bar;
			return spec.test(text) || (marked && text.length >= 45 && mech.test(text));
		};
		const textOf = (el: Element) => clean((el as HTMLElement).innerText ?? el.textContent ?? '');
		const hits = [
			...doc.body.querySelectorAll('p,div,span,aside,footer,small,figcaption,blockquote')
		]
			.filter(visible)
			.filter((el) => noteBox(el, textOf(el)));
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
	const raw = labelText || (countText ? headText.replace(countText, '').trim() : headText);
	const title = raw.replace(/\s+\d[\s\S]*$/, '').trim();
	const num = /\b(\d+)\b/.exec(countText || headText.slice(title.length));
	return { title, declaredTotal: num ? Number(num[1]) : undefined };
}

/** List cards with their group heading, declared total, row titles and "Show N more" count. */
export async function findCards(page: Page): Promise<CardSnapshot[]> {
	const raw = await page.evaluate(() => {
		const doc = globalThis.document;
		const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
		const rowQuery = 'ul>li,ol>li,.row,.r';
		const rawCards = [...doc.body.querySelectorAll('section,article,.card,[class*="card"]')].filter(
			(el) => !el.closest('nav,aside,header,footer') && el.querySelector(rowQuery)
		);
		const cards = rawCards.filter((el) => !rawCards.some((o) => o !== el && el.contains(o)));
		const text = (el: Element | null | undefined) => clean(el?.textContent ?? '');
		const rowText = (row: Element) => {
			const el =
				row.querySelector('.row-title,.row-name,.name,.t>strong,.t>b,.t,strong,b,p') ?? row;
			return clean(((el as HTMLElement).innerText ?? el.textContent ?? '').split('\n')[0] ?? '');
		};
		return cards.map((card) => {
			const head = card.querySelector('h2,h3,.card-head,.card-h,.chead,.ch,header');
			const allRows = [...card.querySelectorAll(rowQuery)].filter(
				(r) => !r.closest('.more,button')
			);
			const rows = allRows
				.filter((r) => !allRows.some((o) => o !== r && o.contains(r)))
				.map(rowText);
			const moreEl = [...card.querySelectorAll('button,a,[role="button"],.more')].find((el) =>
				/\b(?:show|view)\s+\d+\s+more\b/i.test(text(el))
			);
			const more = /\b(?:show|view)\s+(\d+)\s+more\b/i.exec(text(moreEl));
			return {
				headText: text(head),
				labelText: text(head?.querySelector('h2,h3,b,strong')),
				countText: text(head?.querySelector('span')),
				rows,
				moreCount: more ? Number(more[1]) : undefined
			};
		});
	});
	return raw.map(({ headText, labelText, countText, rows, moreCount }) => ({
		...parseCardHeader(headText, labelText, countText),
		rows,
		...(moreCount !== undefined ? { moreCount } : {})
	}));
}

/** Page heading and non-icon action buttons outside list cards and navigation. */
export function findHeaderMeta(page: Page): Promise<{ heading?: string; actions: string[] }> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
		const h1 = doc.body.querySelector('h1');
		const heading = h1 ? clean(h1.textContent ?? '') : undefined;
		const inShell = (el: Element) =>
			Boolean(el.closest('nav,aside,footer,.card,.tabbar,.tabs,.chips,.status,.top-icons,.icons'));
		const isAction = (el: Element) => {
			const cls = typeof el.className === 'string' ? el.className : '';
			return (
				!inShell(el) &&
				!/\b(?:chip|hchip|icon-btn|ib|round)\b/.test(cls) &&
				Boolean(clean(el.textContent ?? ''))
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
		const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
		const h1 = doc.body.querySelector('h1');
		const topWrap = h1?.closest('header,.top,[role="banner"]');
		const topBottom = topWrap
			? topWrap.getBoundingClientRect().bottom
			: (h1?.getBoundingClientRect().bottom ?? 0) + 24;
		const inShell = (el: Element) => Boolean(el.closest('nav,aside,footer,.card,.tabbar,.tabs'));
		const selector =
			'.chips .chip,.chips .hchip,.chips .c,.status .chip,.header .chip,header .chip,header .hchip,.top .chip';
		const raw = [...doc.body.querySelectorAll(selector)].filter((el) => {
			const txt = clean(el.textContent ?? '');
			return !inShell(el) && txt.length > 0 && !/^\d+$/.test(txt);
		});
		const chips = raw.filter((el) => !raw.some((other) => other !== el && other.contains(el)));
		return chips.map((el) => ({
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
		const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
		const h1 = doc.body.querySelector('h1');
		const topWrap = h1?.closest('header,.top,[role="banner"]');
		const topBottom = topWrap
			? topWrap.getBoundingClientRect().bottom
			: (h1?.getBoundingClientRect().bottom ?? 0) + 24;
		const nodes = [...(topWrap ?? doc.body).querySelectorAll('button,a,span')].filter((el) => {
			if (el.closest('nav,aside,footer,.card,.tabbar,.tabs,.chips')) return false;
			const r = el.getBoundingClientRect();
			const txt = clean(el.textContent ?? '');
			return (
				Boolean(el.querySelector('svg')) &&
				/^\d{1,3}$/.test(txt) &&
				r.bottom <= topBottom + 12 &&
				r.width <= 64
			);
		});
		const outer = nodes.filter((el) => !nodes.some((other) => other !== el && other.contains(el)));
		return outer.map((el) => ({
			count: Number(clean(el.textContent ?? '')),
			label: clean(el.getAttribute('aria-label') ?? el.textContent ?? '')
		}));
	});
}
