import type { Page } from '@playwright/test';

export async function auditViewportGlyphs(page: Page): Promise<{
	rawIso: string[];
	overlappingText: string[];
	narrowText: string[];
	clipped: string[];
}> {
	return page.evaluate(() => {
		const txt = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
		const isPainted = (el: Element) => {
			const cs = getComputedStyle(el);
			if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0) return false;
			const clip = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
			return !(cs.position === 'absolute' && el.clientWidth <= 1 && el.clientHeight <= 1 && clip);
		};
		const glyphRects = (el: Element): DOMRect[] => {
			const rects: DOMRect[] = [];
			for (const node of Array.from(el.childNodes)) {
				if (node.nodeType !== Node.TEXT_NODE || !(node.textContent ?? '').trim()) continue;
				const range = document.createRange();
				range.selectNodeContents(node);
				for (const r of Array.from(range.getClientRects())) {
					if (r.width > 0 && r.height > 0) rects.push(r);
				}
			}
			return rects;
		};
		const pageRoot = document.querySelector('[data-v7-page]');
		if (!pageRoot) return { rawIso: [], overlappingText: [], narrowText: [], clipped: [] };
		const rawIso = (txt(pageRoot).match(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\b/g) ?? []).slice(0, 3);
		const overlappingText: string[] = [];
		const entries = Array.from(
			pageRoot.querySelectorAll('h1,h2,h3,h4,p,span,a,button,strong,small,label,time,li,dt,dd,td,th,code,em')
		)
			.filter(isPainted)
			.map((el) => ({ el, text: txt(el), rects: glyphRects(el) }))
			.filter((e) => e.text && e.rects.length);
		for (let i = 0; i < entries.length && overlappingText.length < 3; i += 1) {
			for (let j = i + 1; j < entries.length && overlappingText.length < 3; j += 1) {
				const a = entries[i]!;
				const b = entries[j]!;
				if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
				const hit = a.rects.some((ar) =>
					b.rects.some(
						(br) =>
							Math.min(ar.right, br.right) - Math.max(ar.left, br.left) > 2 &&
							Math.min(ar.bottom, br.bottom) - Math.max(ar.top, br.top) > 2
					)
				);
				if (hit) overlappingText.push(`"${a.text.slice(0, 24)}" overlaps "${b.text.slice(0, 24)}"`);
			}
		}
		const narrowText: string[] = [];
		const clipped: string[] = [];
		for (const el of Array.from(pageRoot.querySelectorAll('p,span,dd,dt,td,strong,em,code,small,time,a,div,li'))) {
			if (el.children.length > 0 || !isPainted(el)) continue;
			const t = txt(el);
			if (t.length < 4) continue;
			const rects = glyphRects(el);
			if (!rects.length) continue;
			const cs = getComputedStyle(el);
			const r = el.getBoundingClientRect();
			const fontSize = parseFloat(cs.fontSize) || 14;
			const lineTops: number[] = [];
			let maxLineW = 0;
			let minLeft = Infinity;
			let maxRight = -Infinity;
			for (const gr of rects) {
				if (gr.width > maxLineW) maxLineW = gr.width;
				if (gr.left < minLeft) minLeft = gr.left;
				if (gr.right > maxRight) maxRight = gr.right;
				if (!lineTops.some((top) => Math.abs(top - gr.top) < fontSize * 0.5)) lineTops.push(gr.top);
			}
			const lines = Math.max(1, lineTops.length);
			const effW = r.width > 2 ? Math.min(r.width, Math.max(maxLineW, maxRight - minLeft)) : maxLineW;
			const longest = t.split(/\s+/).reduce((m, w) => Math.max(m, w.length), 0);
			if (
				(r.width <= 2 && lines >= 2) ||
				(effW < fontSize * 2.4 && lines >= 2) ||
				(lines >= 3 && longest >= 6 && effW < Math.min(longest, 8) * fontSize * 0.55)
			) {
				narrowText.push(`"${t.slice(0, 20)}" (${Math.round(r.width <= 2 ? r.width : effW)}px, ${lines}L)`);
			}
			if ((cs.overflowX === 'hidden' || cs.overflowX === 'clip') && maxRight > r.right + 2) {
				clipped.push(`${t.slice(0, 32)} (${Math.round(maxRight - minLeft)}>${Math.round(r.width)})`);
			}
		}
		return { rawIso, overlappingText, narrowText, clipped };
	});
}
