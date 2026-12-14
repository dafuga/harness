import type { Page } from '@playwright/test';
import type { EyeBox } from './factoryRunUiEyeChecks.types';

function rectsOverlap(a: EyeBox[], b: EyeBox[]): boolean {
	return a.some((ar) =>
		b.some(
			(br) =>
				Math.min(ar.right, br.right) - Math.max(ar.left, br.left) > 2 &&
				Math.min(ar.bottom, br.bottom) - Math.max(ar.top, br.top) > 2
		)
	);
}

function evaluateWrapItem(
	item: { elTag: string; text: string; width: number; right: number; fontSize: number; overflowX: string; rects: EyeBox[] },
	narrowWrappedTexts: Array<{ el: string; text: string; width: number; lines: number; fontSize: number }>,
	extraClippedTexts: Array<{ text: string; scrollW: number; clientW: number }>
): void {
	const lineTops: number[] = [];
	let maxLineW = 0, minLeft = Infinity, maxRight = -Infinity;
	for (const gr of item.rects) {
		maxLineW = Math.max(maxLineW, gr.width);
		minLeft = Math.min(minLeft, gr.left);
		maxRight = Math.max(maxRight, gr.right);
		if (!lineTops.some((top) => Math.abs(top - gr.top) < item.fontSize * 0.5)) lineTops.push(gr.top);
	}
	const lines = Math.max(1, lineTops.length);
	const effW = item.width > 2 ? Math.min(item.width, Math.max(maxLineW, maxRight - minLeft)) : maxLineW;
	const longest = item.text.split(/\s+/).reduce((m, w) => Math.max(m, w.length), 0);
	const badWrap =
		(item.width <= 2 && lines >= 2) ||
		(effW < item.fontSize * 2.4 && lines >= 2) ||
		(lines >= 3 && longest >= 6 && effW < Math.min(longest, 8) * item.fontSize * 0.55);
	if (badWrap && narrowWrappedTexts.length < 4) {
		narrowWrappedTexts.push({
			el: item.elTag,
			text: item.text,
			width: Math.round(item.width <= 2 ? item.width : effW),
			lines,
			fontSize: Math.round(item.fontSize)
		});
	}
	if ((item.overflowX === 'hidden' || item.overflowX === 'clip') && maxRight > item.right + 2 && extraClippedTexts.length < 4) {
		extraClippedTexts.push({ text: item.text, scrollW: Math.round(maxRight - minLeft), clientW: Math.round(item.width) });
	}
}

function scoreOverlapAndWrap(
	raw: Array<{ idx: number; elTag: string; tag: string; leaf: boolean; text: string; width: number; right: number; fontSize: number; overflowX: string; rects: EyeBox[]; related: number[] }>
) {
	const overlappingTexts: Array<{ a: string; b: string }> = [];
	for (let i = 0; i < raw.length && overlappingTexts.length < 3; i += 1) {
		const rel = new Set(raw[i].related);
		for (let j = i + 1; j < raw.length && overlappingTexts.length < 3; j += 1) {
			if (!rel.has(raw[j].idx) && rectsOverlap(raw[i].rects, raw[j].rects)) overlappingTexts.push({ a: raw[i].text, b: raw[j].text });
		}
	}
	const wrapTags = new Set(['p', 'span', 'dd', 'dt', 'td', 'strong', 'em', 'code', 'small', 'time', 'a', 'div', 'li']);
	const narrowWrappedTexts: Array<{ el: string; text: string; width: number; lines: number; fontSize: number }> = [];
	const extraClippedTexts: Array<{ text: string; scrollW: number; clientW: number }> = [];
	for (const item of raw) {
		if (item.leaf && wrapTags.has(item.tag) && item.text.length >= 4) evaluateWrapItem(item, narrowWrappedTexts, extraClippedTexts);
	}
	return { overlappingTexts, narrowWrappedTexts, extraClippedTexts };
}

export async function collectOverlapAndWrapMetrics(page: Page, part: string) {
	const raw = await page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const txt = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
		const isPainted = (el: Element) => {
			const cs = getComputedStyle(el);
			if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0) return false;
			return !(cs.position === 'absolute' && el.clientWidth <= 1 && el.clientHeight <= 1 && (cs.overflowX === 'hidden' || cs.overflowX === 'clip'));
		};
		const glyphRects = (el: Element): EyeBox[] =>
			Array.from(el.childNodes)
				.filter((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim().length > 0)
				.flatMap((n) => {
					const r = document.createRange();
					r.selectNodeContents(n);
					return Array.from(r.getClientRects()).filter((g) => g.width > 0 && g.height > 0).map((g) => ({ top: g.top, left: g.left, right: g.right, bottom: g.bottom, width: g.width, height: g.height }));
				});
		const els = Array.from(root.querySelectorAll('h1,h2,h3,h4,p,span,a,button,strong,small,label,time,li,dt,dd,td,th,code,em')).filter(isPainted);
		return els.map((el, idx) => {
			const cs = getComputedStyle(el), r = el.getBoundingClientRect();
			const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
			return {
				idx,
				elTag: `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`,
				tag: el.tagName.toLowerCase(),
				leaf: el.children.length === 0,
				text: txt(el),
				width: r.width,
				right: r.right,
				fontSize: parseFloat(cs.fontSize) || 14,
				overflowX: cs.overflowX,
				rects: glyphRects(el),
				related: els.map((o, j) => (j > idx && (el.contains(o) || o.contains(el)) ? j : -1)).filter((j) => j >= 0)
			};
		}).filter((e) => e.text && e.rects.length > 0);
	}, part);
	return scoreOverlapAndWrap(raw);
}
