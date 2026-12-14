import type { Page } from '@playwright/test';

async function collectRowCenterMisalignments(page: Page, part: string) {
	return page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const tagCls = (el: Element) => {
			const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
			return `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`;
		};
		const out: Array<{ row: string; a: string; b: string; diffPx: number }> = [];
		for (const row of Array.from(root.querySelectorAll('*')).filter(vis)) {
			if (out.length >= 4) break;
			const pcs = getComputedStyle(row);
			if (!pcs.display.includes('flex') || pcs.flexDirection.startsWith('column') || pcs.alignItems !== 'center') continue;
			const kids = Array.from(row.children)
				.filter((c) => {
					if (!vis(c)) return false;
					const cs = getComputedStyle(c);
					return cs.position !== 'absolute' && cs.position !== 'fixed' && (cs.alignSelf === 'auto' || cs.alignSelf === 'center');
				})
				.map((el) => ({ el, r: el.getBoundingClientRect() }));
			for (let i = 0; i < kids.length && out.length < 4; i += 1) {
				for (let j = i + 1; j < kids.length && out.length < 4; j += 1) {
					const a = kids[i], b = kids[j];
					const sameLine = (b.r.left >= a.r.right - 2 || a.r.left >= b.r.right - 2) && Math.min(a.r.bottom, b.r.bottom) > Math.max(a.r.top, b.r.top);
					if (!sameLine) continue;
					const diff = Math.abs((a.r.top + a.r.bottom) / 2 - (b.r.top + b.r.bottom) / 2);
					if (diff > 2.5) {
						out.push({ row: tagCls(row), a: tagCls(a.el), b: tagCls(b.el), diffPx: Math.round(diff) });
						break;
					}
				}
			}
		}
		return out;
	}, part);
}

function scoreUnevenListRows(
	lists: Array<Array<{ row: string; tag: string; top: number; bottom: number; topSpace: number; bottomSpace: number }>>
) {
	const out: Array<{ row: string; topSpace: number; bottomSpace: number; diffPx: number }> = [];
	for (const rows of lists) {
		if (rows.length < 2 || !rows.every((r) => r.tag === rows[0].tag)) continue;
		const flush = rows.every((r, idx) => idx === 0 || (r.top - rows[idx - 1].bottom >= -2 && r.top - rows[idx - 1].bottom <= 4));
		if (!flush) continue;
		for (const row of rows) {
			const diff = Math.abs(row.topSpace - row.bottomSpace);
			if (row.topSpace >= 4 && row.bottomSpace >= 4 && diff > 4) {
				out.push({ row: row.row, topSpace: row.topSpace, bottomSpace: row.bottomSpace, diffPx: diff });
				if (out.length >= 4) return out;
			}
		}
	}
	return out;
}

async function collectUnevenListRowPaddings(page: Page, part: string) {
	const raw = await page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const tagCls = (el: Element) => {
			const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
			return `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`;
		};
		return Array.from(root.querySelectorAll('ul, ol, [role="list"], .list, .rows, .card, section.ny-card, section'))
			.filter(vis)
			.map((list) =>
				Array.from(list.children)
					.filter((c) => vis(c) && c.getBoundingClientRect().height >= 24 && c.getBoundingClientRect().width >= 160 && c.matches('li, .row, [class*="row"], article, div'))
					.flatMap((row) => {
						const kids = Array.from(row.children).filter((k) => vis(k) && getComputedStyle(k).position !== 'absolute');
						if (!kids.length) return [];
						const rr = row.getBoundingClientRect(), cs = getComputedStyle(row);
						const top = Math.min(...kids.map((k) => k.getBoundingClientRect().top));
						const bottom = Math.max(...kids.map((k) => k.getBoundingClientRect().bottom));
						return [{
							row: tagCls(row),
							tag: row.tagName,
							top: rr.top,
							bottom: rr.bottom,
							topSpace: Math.round(top - (rr.top + (parseFloat(cs.borderTopWidth) || 0))),
							bottomSpace: Math.round(rr.bottom - (parseFloat(cs.borderBottomWidth) || 0) - bottom)
						}];
					})
			);
	}, part);
	return scoreUnevenListRows(raw);
}

export async function collectRowAndListAlignmentMetrics(page: Page, part: string) {
	const [rowCenterMisalignments, unevenListRowPaddings] = await Promise.all([
		collectRowCenterMisalignments(page, part),
		collectUnevenListRowPaddings(page, part)
	]);
	return { rowCenterMisalignments, unevenListRowPaddings };
}
