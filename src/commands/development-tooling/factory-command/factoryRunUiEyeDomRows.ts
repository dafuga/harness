import type { Page } from '@playwright/test';
import type { SiblingRowInfo } from './factoryRunUiEyeChecks.types';

/**
 * Shared predicate used by both the uneven-list-row check and the 12px sibling-gap
 * check so they can never contradict each other: siblings of the same kind inside
 * one container, with a divider border or without their own rounded card frame,
 * are list rows where gap 0 is valid.
 */
export function isListRowPair(a: SiblingRowInfo, b: SiblingRowInfo): boolean {
	if (a.tag !== b.tag || a.cls !== b.cls) return false;
	if (a.isAlertOrNotice || b.isAlertOrNotice) return false;
	if (a.hasOwnRoundedFrame && b.hasOwnRoundedFrame) return false;
	return a.hasDividerBorder || b.hasDividerBorder || (!a.hasOwnRoundedFrame && !b.hasOwnRoundedFrame);
}

/** True when two adjacent siblings are separate framed cards that must keep >= 12px spacing. */
export function isSeparateCardPair(a: SiblingRowInfo, b: SiblingRowInfo): boolean {
	if (isListRowPair(a, b)) return false;
	return (
		a.hasOwnRoundedFrame &&
		b.hasOwnRoundedFrame &&
		a.height >= 44 &&
		b.height >= 44 &&
		a.width >= 160 &&
		b.width >= 160
	);
}

/** Score adjacent non-row sibling pairs that touch (< 12px) inside a form, card, or card list. */
export function scoreTightSiblingGaps(
	groups: Array<Array<SiblingRowInfo & { el: string; text: string; top: number; bottom: number; isAct: boolean; isNote: boolean; isPDiv: boolean }>>,
	successRe: RegExp
): Array<{ prev: string; next: string; gap: number }> {
	const out: Array<{ prev: string; next: string; gap: number }> = [];
	for (const kids of groups) {
		for (let i = 0; i + 1 < kids.length && out.length < 4; i += 1) {
			const a = kids[i], b = kids[i + 1];
			if (isListRowPair(a, b)) continue;
			const noteA = a.isNote || (a.isPDiv && successRe.test(a.text));
			const noteB = b.isNote || (b.isPDiv && successRe.test(b.text));
			const gap = Math.round(b.top - a.bottom);
			if ((isSeparateCardPair(a, b) || (a.isAct && b.isAct && (noteA || noteB))) && gap >= -2 && gap < 12) {
				out.push({ prev: a.el, next: b.el, gap });
			}
		}
	}
	return out;
}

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
	lists: Array<Array<SiblingRowInfo & { row: string; top: number; bottom: number; topSpace: number; bottomSpace: number }>>
) {
	const out: Array<{ row: string; topSpace: number; bottomSpace: number; diffPx: number }> = [];
	for (const rows of lists) {
		if (rows.length < 2) continue;
		const allRows = rows.every((r, idx) => idx === 0 || isListRowPair(rows[idx - 1], r));
		const flush = rows.every((r, idx) => idx === 0 || (r.top - rows[idx - 1].bottom >= -2 && r.top - rows[idx - 1].bottom <= 4));
		if (!allRows || !flush) continue;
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
		const clsOf = (el: Element) =>
			typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
		const noteSel = '[role="alert"],[role="status"],.ask-confirm,.error-note,.sent-note,.notice,.banner,.confirm';
		const rowInfo = (el: Element, parentBg: string) => {
			const cs = getComputedStyle(el);
			const r = el.getBoundingClientRect();
			const bw = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map((v) => parseFloat(v) || 0);
			const rTop = Math.max(parseFloat(cs.borderTopLeftRadius) || 0, parseFloat(cs.borderTopRightRadius) || 0);
			const rBot = Math.max(parseFloat(cs.borderBottomLeftRadius) || 0, parseFloat(cs.borderBottomRightRadius) || 0);
			const bg = cs.backgroundColor;
			const distinctBg = bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent' && bg !== parentBg;
			const hasOwnRoundedFrame = rTop >= 4 && rBot >= 4 && ((bw[0] > 0 && bw[1] > 0 && bw[2] > 0 && bw[3] > 0) || (cs.boxShadow !== 'none' && Boolean(cs.boxShadow)) || distinctBg);
			const hasDividerBorder = (bw[0] > 0 || bw[2] > 0) && !(bw[1] > 0 && bw[3] > 0);
			return { tag: el.tagName, cls: clsOf(el), width: r.width, height: r.height, hasDividerBorder, hasOwnRoundedFrame, isAlertOrNotice: el.matches(noteSel) };
		};
		return Array.from(root.querySelectorAll('ul, ol, [role="list"], .list, .rows, .card, section.ny-card, section'))
			.filter(vis)
			.map((list) => {
				const parentBg = getComputedStyle(list).backgroundColor;
				return Array.from(list.children)
					.filter((c) => vis(c) && c.getBoundingClientRect().height >= 24 && c.getBoundingClientRect().width >= 160 && c.matches('li, .row, [class*="row"], article, div'))
					.flatMap((row) => {
						const kids = Array.from(row.children).filter((k) => vis(k) && getComputedStyle(k).position !== 'absolute');
						if (!kids.length) return [];
						const rr = row.getBoundingClientRect(), cs = getComputedStyle(row), info = rowInfo(row, parentBg);
						const top = Math.min(...kids.map((k) => k.getBoundingClientRect().top));
						const bottom = Math.max(...kids.map((k) => k.getBoundingClientRect().bottom));
						return [{
							...info,
							row: `<${row.tagName.toLowerCase()}${info.cls ? '.' + info.cls : ''}>`,
							top: rr.top,
							bottom: rr.bottom,
							topSpace: Math.round(top - (rr.top + (parseFloat(cs.borderTopWidth) || 0))),
							bottomSpace: Math.round(rr.bottom - (parseFloat(cs.borderBottomWidth) || 0) - bottom)
						}];
					});
			});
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
