import type { Page } from '@playwright/test';
import type { BoxEdge, GluedEntry } from './factoryRunUiEyeChecks.types';

const SPACE_BEFORE_PUNCT_RE = /[^\s]\s+(?:[:,%]|\.(?!\.))/g;
const ASYM_DASH_RE = /[A-Za-z0-9][—–]\s|\s[—–][A-Za-z0-9]/g;
const STARTS_WITH_PUNCT_RE = /^(?:[:,%]|\.(?!\.))/;
const ENDS_WITH_WORD_RE = /[A-Za-z0-9)\]]$/;
const LEADING_SEP_RE = /^[·•|,]/;

function pushCap(list: GluedEntry[], seen: Set<string>, el: string, sample: string): void {
	if (list.length >= 4 || seen.has(sample)) return;
	seen.add(sample);
	list.push({ el, text: sample.slice(0, 48) });
}

function sameVisualLine(a: BoxEdge, b: BoxEdge): boolean {
	const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
	return overlap > 0 && Math.abs(a.top - b.top) < Math.max(a.height, b.height) * 0.7;
}

function checkSiblingPunctAndWrap(
	el: string,
	a: { rawText: string; end: BoxEdge | null },
	b: { rawText: string; start: BoxEdge | null },
	out: { spacePunct: GluedEntry[]; seenP: Set<string>; leadSep: GluedEntry[]; seenS: Set<string>; asymSep: GluedEntry[]; seenA: Set<string> }
): void {
	const aTrim = a.rawText.trim();
	const bTrim = b.rawText.trim();
	if (!aTrim || !bTrim || !a.end || !b.start) return;
	if (b.start.top >= a.end.bottom - 2 && LEADING_SEP_RE.test(bTrim)) {
		pushCap(out.leadSep, out.seenS, el, bTrim);
		return;
	}
	if (!sameVisualLine(a.end, b.start)) return;
	const gap = b.start.left - a.end.right;
	const gluedDashRight = /[A-Za-z0-9]$/.test(a.rawText) && /^[—–]\s/.test(b.rawText) && gap < 2;
	const gluedDashLeft = /\s[—–]$/.test(a.rawText) && /^[A-Za-z0-9]/.test(b.rawText) && gap < 2;
	if (gluedDashRight || gluedDashLeft) {
		pushCap(out.asymSep, out.seenA, el, `${aTrim.slice(-18)}${bTrim.slice(0, 18)}`);
		return;
	}
	if (!ENDS_WITH_WORD_RE.test(aTrim) || !STARTS_WITH_PUNCT_RE.test(bTrim)) return;
	const hasWhitespaceGap = /\s$/.test(a.rawText) || /^\s/.test(b.rawText);
	if (gap >= 2 || hasWhitespaceGap) {
		pushCap(out.spacePunct, out.seenP, el, `${aTrim.slice(-18)} ${bTrim.slice(0, 18)}`);
	}
}

function scorePunctAndWrap(
	containers: Array<{
		el: string;
		rawTextNodes: string[];
		kids: Array<{ rawText: string; start: BoxEdge | null; end: BoxEdge | null }>;
	}>,
	wrappedSeps: Array<{ el: string; sample: string }>
) {
	const out = {
		spacePunct: [] as GluedEntry[],
		seenP: new Set<string>(),
		leadSep: [] as GluedEntry[],
		seenS: new Set<string>(),
		asymSep: [] as GluedEntry[],
		seenA: new Set<string>()
	};
	for (const w of wrappedSeps) pushCap(out.leadSep, out.seenS, w.el, w.sample);
	for (const c of containers) {
		for (const raw of c.rawTextNodes) {
			for (const m of raw.matchAll(SPACE_BEFORE_PUNCT_RE)) {
				const start = Math.max(0, (m.index ?? 0) - 12);
				pushCap(out.spacePunct, out.seenP, c.el, raw.slice(start, start + 36).trim());
			}
			for (const m of raw.matchAll(ASYM_DASH_RE)) {
				const start = Math.max(0, (m.index ?? 0) - 12);
				pushCap(out.asymSep, out.seenA, c.el, raw.slice(start, start + 36).trim());
			}
		}
		for (let i = 0; i + 1 < c.kids.length; i += 1) {
			checkSiblingPunctAndWrap(c.el, c.kids[i], c.kids[i + 1], out);
		}
	}
	return {
		spaceBeforePunctTexts: out.spacePunct,
		leadingSeparatorLines: out.leadSep,
		asymmetricSepTexts: out.asymSep
	};
}

async function collectSiblingBoxes(page: Page, part: string) {
	const raw = await page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const toEdge = (g: DOMRect) => ({ top: g.top, bottom: g.bottom, left: g.left, right: g.right, height: g.height });
		const rectsOf = (node: Node) => {
			if (node.nodeType === Node.TEXT_NODE) {
				const r = document.createRange();
				r.selectNodeContents(node);
				return Array.from(r.getClientRects()).filter((x) => x.width > 0 && x.height > 0).map(toEdge);
			}
			return node.nodeType === Node.ELEMENT_NODE && vis(node as Element) ? [toEdge((node as Element).getBoundingClientRect())] : [];
		};
		return Array.from(root.querySelectorAll('p,span,div,li,a,button,h1,h2,h3,h4,dd,dt,small,strong,td'))
			.filter((el) => vis(el) && !el.closest('code, pre, script, style'))
			.map((el) => {
				const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
				const childNodes = Array.from(el.childNodes);
				return {
					el: `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`,
					rawTextNodes: childNodes.filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? ''),
					kids: childNodes.map((n) => ({ rawText: n.textContent ?? '', rects: rectsOf(n) }))
				};
			});
	}, part);
	return raw.map((c) => ({
		el: c.el,
		rawTextNodes: c.rawTextNodes,
		kids: c.kids
			.filter((k) => k.rawText.trim().length > 0 && k.rects.length > 0)
			.map((k) => ({ rawText: k.rawText, start: k.rects[0], end: k.rects[k.rects.length - 1] }))
	}));
}

async function collectWrappedTextSeps(page: Page, part: string) {
	return page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const checkNode = (node: Node): string | null => {
			const text = node.textContent ?? '';
			for (const m of text.matchAll(/[·•|,]/g)) {
				const idx = m.index ?? 0;
				const prevIdx = text.slice(0, idx).search(/\S\s*$/);
				if (prevIdx < 0) continue;
				const rCur = document.createRange(), rPrev = document.createRange();
				rCur.setStart(node, idx); rCur.setEnd(node, idx + 1);
				rPrev.setStart(node, prevIdx); rPrev.setEnd(node, prevIdx + 1);
				const cBox = rCur.getBoundingClientRect(), pBox = rPrev.getBoundingClientRect();
				if (cBox.width > 0 && pBox.width > 0 && cBox.top >= pBox.bottom - 2) {
					return text.slice(idx, idx + 36).trim();
				}
			}
			return null;
		};
		const out: Array<{ el: string; sample: string }> = [];
		const els = Array.from(root.querySelectorAll('p,span,div,li,a,button,h1,h2,h3,h4,dd,dt,small,strong,td')).filter(
			(el) => vis(el) && !el.closest('code, pre, script, style')
		);
		for (const el of els) {
			if (out.length >= 4) break;
			const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
			const elTag = `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`;
			const hit = Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE).map(checkNode).find(Boolean);
			if (hit) out.push({ el: elTag, sample: hit });
		}
		return out;
	}, part);
}

export async function collectPunctAndWrapSepMetrics(page: Page, part: string) {
	const [containers, wrappedSeps] = await Promise.all([
		collectSiblingBoxes(page, part),
		collectWrappedTextSeps(page, part)
	]);
	return scorePunctAndWrap(containers, wrappedSeps);
}
