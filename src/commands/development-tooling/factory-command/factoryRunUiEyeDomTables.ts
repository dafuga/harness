import type { Page } from '@playwright/test';

const DUP_RE = /\b(active|idle|blocked|open|closed|pending|passed|failed|queued|sent|running|done|ready|sample|offline|online)\s+\1\b/i;
const ONE_RE = /^(active|idle|blocked|open|closed|pending|passed|failed|queued|sent|running|done|ready|sample|offline|online)$/i;

function scoreSingleTable(
	table: { headers: string[]; rows: boolean[][] },
	emptyTableColumns: Array<{ header: string; rows: number }>,
	emptyTableCells: Array<{ header: string; row: number }>
): void {
	const emptyCnt = new Map<number, number>(), totalCnt = new Map<number, number>();
	table.rows.forEach((cells, rIdx) => {
		cells.forEach((isEmpty, cIdx) => {
			totalCnt.set(cIdx, (totalCnt.get(cIdx) ?? 0) + 1);
			if (!isEmpty) return;
			emptyCnt.set(cIdx, (emptyCnt.get(cIdx) ?? 0) + 1);
			if (emptyTableCells.length < 6) emptyTableCells.push({ header: table.headers[cIdx] ?? `col-${cIdx + 1}`, row: rIdx + 1 });
		});
	});
	for (const [cIdx, tot] of totalCnt) {
		if (tot > 0 && (emptyCnt.get(cIdx) ?? 0) === tot && emptyTableColumns.length < 4) {
			emptyTableColumns.push({ header: table.headers[cIdx] ?? `col-${cIdx + 1}`, rows: tot });
		}
	}
}

function scoreEmptyTables(tables: Array<{ headers: string[]; rows: boolean[][] }>) {
	const emptyTableColumns: Array<{ header: string; rows: number }> = [];
	const emptyTableCells: Array<{ header: string; row: number }> = [];
	for (const table of tables) scoreSingleTable(table, emptyTableColumns, emptyTableCells);
	return { emptyTableColumns, emptyTableCells };
}

function scoreDuplicateStatuses(
	inlineNodes: Array<{ el: string; text: string }>,
	cards: Array<{ el: string; leaves: string[] }>
) {
	const duplicateStatusWords: Array<{ el: string; text: string }> = [];
	for (const n of inlineNodes) {
		const m = DUP_RE.exec(n.text);
		if (m && duplicateStatusWords.length < 4) duplicateStatusWords.push({ el: n.el, text: m[0] });
	}
	for (const card of cards) {
		const counts = new Map<string, { raw: string; n: number }>();
		for (const t of card.leaves) {
			if (!ONE_RE.test(t)) continue;
			const cur = counts.get(t.toLowerCase());
			counts.set(t.toLowerCase(), { raw: cur?.raw ?? t, n: (cur?.n ?? 0) + 1 });
		}
		for (const e of counts.values()) {
			if (e.n >= 2 && duplicateStatusWords.length < 4) duplicateStatusWords.push({ el: card.el, text: `${e.raw} (x${e.n} in card)` });
		}
	}
	return duplicateStatusWords;
}

export async function collectTableAndStatusMetrics(page: Page, part: string) {
	const raw = await page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const txt = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
		const tagCls = (el: Element) => {
			const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
			return `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`;
		};
		const tables = Array.from(root.querySelectorAll('table')).filter(vis).map((t) => ({
			headers: Array.from(t.querySelectorAll('thead th, tr:first-child th')).map((th, i) => txt(th) || `col-${i + 1}`),
			rows: Array.from(t.querySelectorAll('tbody tr')).filter(vis).map((tr) =>
				Array.from(tr.querySelectorAll('td')).filter((td) => getComputedStyle(td).display !== 'none').map((td) => !txt(td) && !td.querySelector('img, svg, button, input, a'))
			)
		}));
		const inlineNodes = Array.from(root.querySelectorAll('span,p,td,dd,div,h1,h2,h3,li,button,a'))
			.filter((el) => vis(el) && el.children.length <= 2)
			.map((el) => ({ el: tagCls(el), text: txt(el) }));
		const cards = Array.from(root.querySelectorAll('article, .card, .ny-card, .tile, section.ny-card, .grid > div, dl'))
			.filter((c) => vis(c) && !c.querySelector('article, tr'))
			.map((c) => ({
				el: tagCls(c),
				leaves: Array.from(c.querySelectorAll('span,p,dd,div,strong,small'))
					.filter((l) => vis(l) && l.children.length === 0 && !l.closest('button, a'))
					.map(txt)
			}));
		const statusLabelLeaves = Array.from(root.querySelectorAll('span,p,dd,td,small,strong,em,b,mark,div'))
			.filter(
				(l) =>
					vis(l) &&
					l.children.length === 0 &&
					!l.closest('code, pre, kbd, samp, h1, h2, h3, a, button, th')
			)
			.map((l) => ({ el: tagCls(l), text: txt(l) }))
			.filter((l) => l.text.length >= 2 && l.text.length <= 32 && !/\s/.test(l.text))
			.slice(0, 60);
		const placeholderTextLeaves = Array.from(root.querySelectorAll('span,p,dd,td,small,strong,em,b,mark,div,figcaption,h2,h3'))
			.filter(
				(l) =>
					vis(l) &&
					l.children.length === 0 &&
					!l.closest('code, pre, kbd, samp, th, dt, label')
			)
			.map((l) => ({ el: tagCls(l), text: txt(l) }))
			.filter((l) => l.text.length >= 3 && l.text.length <= 48)
			.slice(0, 80);
		return { tables, inlineNodes, cards, statusLabelLeaves, placeholderTextLeaves };
	}, part);
	return {
		...scoreEmptyTables(raw?.tables ?? []),
		duplicateStatusWords: scoreDuplicateStatuses(raw?.inlineNodes ?? [], raw?.cards ?? []),
		statusLabelLeaves: raw?.statusLabelLeaves ?? [],
		placeholderTextLeaves: raw?.placeholderTextLeaves ?? []
	};
}
