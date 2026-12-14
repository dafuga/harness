import type { Page } from '@playwright/test';

function parseRgba(raw: string): [number, number, number, number] | null {
	const m = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/.exec(raw);
	return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])] : null;
}

function blendRgba(
	t: [number, number, number, number],
	b: [number, number, number]
): [number, number, number] {
	return [
		Math.round(t[0] * t[3] + b[0] * (1 - t[3])),
		Math.round(t[1] * t[3] + b[1] * (1 - t[3])),
		Math.round(t[2] * t[3] + b[2] * (1 - t[3]))
	];
}

function relativeLum([r, g, b]: [number, number, number]): number {
	const f = (v: number) => {
		const s = v / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function effectiveBgRgb(bgColors: string[]): [number, number, number] {
	const layers: Array<[number, number, number, number]> = [];
	for (const raw of bgColors) {
		const c = parseRgba(raw);
		if (c && c[3] > 0) {
			layers.push(c);
			if (c[3] >= 0.999) break;
		}
	}
	let rgb: [number, number, number] = [255, 255, 255];
	for (let i = layers.length - 1; i >= 0; i -= 1) rgb = blendRgba(layers[i], rgb);
	return rgb;
}

export async function collectContrastMetrics(page: Page, part: string) {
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
		return Array.from(root.querySelectorAll('button, a.ny-review, a.pbtn, .hx-pill, .pill, .badge, .chip, .tag'))
			.filter((el) => vis(el) && !(el as HTMLButtonElement).disabled)
			.map((el) => {
				const cs = getComputedStyle(el);
				const bgs: string[] = [];
				for (let cur: Element | null = el; cur; cur = cur.parentElement) bgs.push(getComputedStyle(cur).backgroundColor);
				return { tag: el.tagName.toLowerCase(), text: txt(el), opacity: parseFloat(cs.opacity), color: cs.color, bgs };
			});
	}, part);
	const lowContrastControls: Array<{ tag: string; text: string; ratio: number; fg: string; bg: string }> = [];
	for (const item of Array.isArray(raw) ? raw : []) {
		const fgRaw = item.text && item.opacity >= 0.85 ? parseRgba(item.color) : null;
		if (!fgRaw) continue;
		const bgRgb = effectiveBgRgb(item.bgs);
		const fgRgb = blendRgba(fgRaw, bgRgb);
		const l1 = relativeLum(fgRgb), l2 = relativeLum(bgRgb);
		const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
		if (ratio < 4.5) {
			lowContrastControls.push({ tag: item.tag, text: item.text, ratio: Math.round(ratio * 100) / 100, fg: `rgb(${fgRgb.join(',')})`, bg: `rgb(${bgRgb.join(',')})` });
			if (lowContrastControls.length >= 4) break;
		}
	}
	return { lowContrastControls };
}

function brokenImageReason(img: { tag: string; src: string; complete: boolean; naturalWidth: number }): string {
	if (img.tag === 'hx-img') return 'uncompiled <hx-img> element (not a loaded <img>)';
	if (!img.src) return 'missing src';
	if (!img.complete) return 'not complete';
	return img.naturalWidth === 0 ? 'naturalWidth=0' : '';
}

export async function collectBrokenImagesMetrics(page: Page, part: string) {
	const raw = await page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const clsList = (el: Element | null) =>
			el && typeof (el as HTMLElement).className === 'string'
				? (el as HTMLElement).className.trim().split(/\s+/).filter(Boolean)
				: [];
		return Array.from(root.querySelectorAll('img, hx-img')).map((el) => {
			const cs = getComputedStyle(el), img = el as HTMLImageElement;
			const selfCls = clsList(el).slice(0, 2).join('.');
			const self = `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${selfCls ? '.' + selfCls : ''}`;
			const pCls = clsList(el.parentElement)[0];
			return {
				hidden: cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0,
				tag: el.tagName.toLowerCase(),
				selector: el.parentElement && pCls ? `${el.parentElement.tagName.toLowerCase()}.${pCls} > ${self}` : self,
				src: (el.getAttribute('src') ?? '').trim().slice(0, 120),
				alt: (el.getAttribute('alt') ?? '').slice(0, 40),
				complete: Boolean(img.complete),
				naturalWidth: Number(img.naturalWidth || 0)
			};
		});
	}, part);
	const brokenImages = (Array.isArray(raw) ? raw : [])
		.filter((img) => !img.hidden)
		.flatMap((img) => {
			const reason = brokenImageReason(img);
			return reason ? [{ selector: img.selector, src: img.src, alt: img.alt, reason }] : [];
		})
		.slice(0, 4);
	return { brokenImages };
}

function isCircleOrPill(rawR: string, w: number, h: number): boolean {
	const rPx = parseFloat(rawR) || 0;
	if (rPx <= 0) return false;
	if (rawR.includes('%')) return rPx >= 49;
	return rPx >= 999 || (w <= 80 && h <= 80 && rPx >= Math.min(w, h) / 2 - 1);
}

function scoreRoundedAndMargins(raw: {
	roundedCandidates: Array<{ el: string; text: string; br: { l: number; r: number; t: number; b: number; w: number; h: number }; sr: boolean; rawR: string; rects: Array<{ l: number; r: number; t: number; b: number }> }>;
	cLeft: number;
	cRight: number;
	blocks: Array<{ el: string; l: number; r: number; w: number; h: number }>;
}) {
	const roundedBoxOverflows: Array<{ el: string; text: string; textW: number; boxW: number }> = [];
	for (const c of raw?.roundedCandidates ?? []) {
		if (c.sr || c.br.w > 260 || !c.rects.length || !isCircleOrPill(c.rawR, c.br.w, c.br.h)) continue;
		const minL = Math.min(...c.rects.map((g) => g.l)), maxR = Math.max(...c.rects.map((g) => g.r));
		const minT = Math.min(...c.rects.map((g) => g.t)), maxB = Math.max(...c.rects.map((g) => g.b));
		if (minL < c.br.l - 1 || maxR > c.br.r + 1 || minT < c.br.t - 1 || maxB > c.br.b + 1) {
			roundedBoxOverflows.push({ el: c.el, text: c.text, textW: Math.round(maxR - minL), boxW: Math.round(c.br.w) });
			if (roundedBoxOverflows.length >= 4) break;
		}
	}
	const cLeft = raw?.cLeft ?? 0;
	const cRight = raw?.cRight ?? 0;
	const cWidth = Math.max(1, cRight - cLeft);
	const wide = (raw?.blocks ?? []).filter((b) => b.w >= cWidth * 0.5 && b.h > 12);
	const maxW = wide.length ? Math.max(...wide.map((b) => b.w)) : 0;
	const asymmetricMargins = wide
		.filter((b) => b.w >= maxW - 24)
		.map((b) => ({ el: b.el, leftMargin: Math.round(b.l - cLeft), rightMargin: Math.round(cRight - b.r) }))
		.filter((m) => Math.abs(m.leftMargin - m.rightMargin) > 4)
		.slice(0, 4);
	return { roundedBoxOverflows, asymmetricMargins };
}

export async function collectRoundedAndMarginMetrics(page: Page, part: string, isShell: boolean) {
	const raw = await page.evaluate(
		({ partName, shell }) => {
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
			const roundedCandidates = Array.from(root.querySelectorAll('span,div,a,button,p,strong,small')).filter(vis).map((el) => {
				const br = el.getBoundingClientRect(), cs = getComputedStyle(el);
				const rects = Array.from(el.childNodes)
					.filter((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim().length > 0)
					.flatMap((n) => {
						const rg = document.createRange();
						rg.selectNodeContents(n);
						return Array.from(rg.getClientRects()).filter((g) => g.width > 0 && g.height > 0).map((g) => ({ l: g.left, r: g.right, t: g.top, b: g.bottom }));
					});
				return { el: tagCls(el), text: txt(el).slice(0, 24), br: { l: br.left, r: br.right, t: br.top, b: br.bottom, w: br.width, h: br.height }, sr: br.width <= 2 && br.height <= 2 && cs.position === 'absolute' && cs.overflow === 'hidden', rawR: cs.borderTopLeftRadius || '', rects };
			});
			const rr = root.getBoundingClientRect(), rcs = getComputedStyle(root);
			const cLeft = rr.left + (parseFloat(rcs.paddingLeft) || 0) + (parseFloat(rcs.borderLeftWidth) || 0);
			const cRight = rr.right - (parseFloat(rcs.paddingRight) || 0) - (parseFloat(rcs.borderRightWidth) || 0);
			const blocks = !shell && window.innerWidth <= 800
				? Array.from(root.querySelectorAll('article,.hx-card,.ny-tile,[data-card],section,dl,ul,ol,form,.card'))
						.filter((el) => vis(el) && !el.closest('nav,header'))
						.map((el) => { const r = el.getBoundingClientRect(); return { el: tagCls(el), l: r.left, r: r.right, w: r.width, h: r.height }; })
				: [];
			return { roundedCandidates, cLeft, cRight, blocks };
		},
		{ partName: part, shell: isShell }
	);
	return scoreRoundedAndMargins(raw);
}
