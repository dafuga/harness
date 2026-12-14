import type { Page } from '@playwright/test';

async function collectPunctOnlyWrapLines(page: Page, part: string) {
	return page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const out: Array<{ el: string; text: string }> = [];
		const els = Array.from(root.querySelectorAll('p,span,div,li,a,dd,dt,td,small,strong')).filter(
			(el) => vis(el) && el.children.length === 0 && !el.closest('code, pre, script, style')
		);
		for (const el of els) {
			if (out.length >= 4) break;
			const node = Array.from(el.childNodes).find((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim().length > 2);
			if (!node) continue;
			const text = node.textContent ?? '';
			const rAll = document.createRange();
			rAll.selectNodeContents(node);
			if (rAll.getClientRects().length < 2) continue;
			const lineChars = new Map<number, string>();
			for (let i = 0; i < text.length; i += 1) {
				const rc = document.createRange();
				rc.setStart(node, i); rc.setEnd(node, i + 1);
				const b = rc.getBoundingClientRect();
				if (b.width <= 0 || b.height <= 0) continue;
				const key = Math.round(b.top / 4);
				lineChars.set(key, (lineChars.get(key) ?? '') + text[i]);
			}
			const lines = [...lineChars.entries()].sort((a, b) => a[0] - b[0]).map(([, s]) => s.trim());
			const badLine = lines.slice(1).find((ln) => ln.length > 0 && /^[.,;:!?—–\-·•|()[\]{}/]+$/.test(ln));
			if (badLine) {
				const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
				out.push({ el: `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`, text: badLine });
			}
		}
		return out;
	}, part);
}

async function collectBrokenTableIdentifiers(page: Page, part: string) {
	return page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const out: Array<{ el: string; ident: string; spareColPx: number }> = [];
		for (const table of Array.from(root.querySelectorAll('table')).filter(vis)) {
			const rows = Array.from(table.querySelectorAll('tbody tr')).filter(vis);
			let maxSpare = 0;
			for (const tr of rows) {
				for (const td of Array.from(tr.querySelectorAll('td')).filter(vis)) {
					const r = document.createRange();
					r.selectNodeContents(td);
					const rects = Array.from(r.getClientRects()).filter((g) => g.width > 0 && g.height > 0);
					const usedW = rects.length ? Math.max(...rects.map((g) => g.width)) : 0;
					maxSpare = Math.max(maxSpare, Math.round(td.clientWidth - usedW));
				}
			}
			if (maxSpare < 40) continue;
			for (const td of Array.from(table.querySelectorAll('td, th')).filter(vis)) {
				if (out.length >= 4) break;
				for (const node of Array.from(td.childNodes)) {
					if (node.nodeType !== Node.TEXT_NODE) continue;
					const text = node.textContent ?? '';
					for (const m of text.matchAll(/[A-Za-z_][A-Za-z0-9_]{5,}/g)) {
						const start = m.index ?? 0;
						const r = document.createRange();
						r.setStart(node, start); r.setEnd(node, start + m[0].length);
						const tops = new Set(Array.from(r.getClientRects()).filter((g) => g.width > 0).map((g) => Math.round(g.top / 6)));
						if (tops.size >= 2) {
							out.push({ el: `<${td.tagName.toLowerCase()}>`, ident: m[0].slice(0, 32), spareColPx: maxSpare });
							break;
						}
					}
				}
			}
		}
		return out;
	}, part);
}

async function collectStretchedPhoneLabels(page: Page, part: string) {
	return page.evaluate((partName) => {
		if (window.innerWidth > 640) return [];
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const ctrlAncestor = 'button,a,input,select,textarea,[role="button"],[role="tab"],[role="link"],[role="radio"],[role="option"],[role="checkbox"],[role="switch"]';
		const out: Array<{ el: string; text: string; boxH: number; contentH: number }> = [];
		const els = Array.from(root.querySelectorAll('span,p,label,dt,dd,small,strong')).filter(
			(el) => vis(el) && el.children.length === 0 && !el.closest(ctrlAncestor)
		);
		for (const el of els) {
			if (out.length >= 4) break;
			const text = ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
			if (!text || text.length > 48) continue;
			const r = el.getBoundingClientRect();
			if (r.height < 44 || r.height > 68) continue;
			const rg = document.createRange();
			rg.selectNodeContents(el);
			const rects = Array.from(rg.getClientRects()).filter((g) => g.width > 0 && g.height > 0);
			const contentH = rects.length ? Math.max(...rects.map((g) => g.bottom)) - Math.min(...rects.map((g) => g.top)) : 0;
			if (contentH > 0 && contentH <= 24 && r.height - contentH >= 20) {
				const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
				out.push({ el: `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`, text: text.slice(0, 32), boxH: Math.round(r.height), contentH: Math.round(contentH) });
			}
		}
		return out;
	}, part);
}

export async function collectJudgeExtraHintMetrics(page: Page, part: string) {
	const [punctuationOnlyWrapLines, brokenTableIdentifiers, stretchedPhoneLabels] = await Promise.all([
		collectPunctOnlyWrapLines(page, part),
		collectBrokenTableIdentifiers(page, part),
		collectStretchedPhoneLabels(page, part)
	]);
	return { punctuationOnlyWrapLines, brokenTableIdentifiers, stretchedPhoneLabels };
}
