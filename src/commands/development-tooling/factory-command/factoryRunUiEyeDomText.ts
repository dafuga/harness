import type { Page } from '@playwright/test';
import type { BoxEdge, GluedEntry, SiblingRowInfo } from './factoryRunUiEyeChecks.types';
import { scoreTightSiblingGaps } from './factoryRunUiEyeDomRows';

const LEAKED_LIT_RE = /(?:\[object Object\]|\b(?:true|false|undefined|null)\b)/;
const NUM_RE = /\b\d+(?!(?:px|rem|dvh|min|mins|sec|secs|hrs|days|wks|mos|yrs|st|nd|rd|th|am|pm)\b)[a-z]{3,}\b/g;
const DOT_RE = /[A-Za-z0-9]+[·•]|[·•][A-Za-z0-9]+/g;
const COMMA_RE = /[A-Za-z0-9]+,[A-Za-z][A-Za-z0-9]*/g;
const HEX_RE = /^[a-f0-9]{7,40}$/i;
const BUSY_RE = /\b(?:sending|saving|loading|submitting)\s*(?:\.\.\.|…)/i;
const SUCCESS_RE = /\b(?:answer sent|feedback sent|message sent|saved|submitted)\b/i;

function pushUnique(list: GluedEntry[], seen: Set<string>, el: string, sample: string): void {
	if (list.length >= 4 || seen.has(sample)) return;
	seen.add(sample);
	list.push({ el, text: sample.slice(0, 48) });
}

function scanAdjacentPair(
	elTag: string,
	a: { text: string; end: BoxEdge | null },
	b: { text: string; start: BoxEdge | null },
	glued: GluedEntry[],
	comma: GluedEntry[],
	seenG: Set<string>,
	seenC: Set<string>
): void {
	if (!a.text || !b.text || /\s$/.test(a.text) || /^\s/.test(b.text) || !a.end || !b.start) return;
	const gluedWord = /[A-Za-z0-9]$/.test(a.text) && /^[A-Za-z]/.test(b.text);
	const gluedDot = (/[A-Za-z0-9]$/.test(a.text) && /^[·•]/.test(b.text)) || (/[·•]$/.test(a.text) && /^[A-Za-z0-9]/.test(b.text));
	const gluedComma = /,$/.test(a.text) && /^[A-Za-z]/.test(b.text);
	if (!gluedWord && !gluedDot && !gluedComma) return;
	const sameLine =
		Math.min(a.end.bottom, b.start.bottom) - Math.max(a.end.top, b.start.top) > 0 &&
		Math.abs(a.end.top - b.start.top) < Math.max(a.end.height, b.start.height) * 0.7;
	const gap = b.start.left - a.end.right;
	if (!sameLine || gap < -4 || gap >= 2) return;
	const sample = `${a.text.trim().slice(-16)}${b.text.trim().slice(0, 16)}`;
	if (gluedComma) pushUnique(comma, seenC, elTag, sample);
	else pushUnique(glued, seenG, elTag, sample);
}

function scanTextContainer(
	c: { el: string; rawTextNodes: string[]; kids: Array<{ text: string; start: BoxEdge | null; end: BoxEdge | null }> },
	gluedTexts: GluedEntry[],
	commaGluedTexts: GluedEntry[],
	seenG: Set<string>,
	seenC: Set<string>
): void {
	for (const t of c.rawTextNodes) {
		for (const m of t.matchAll(NUM_RE)) if (!HEX_RE.test(m[0])) pushUnique(gluedTexts, seenG, c.el, m[0]);
		for (const m of t.matchAll(DOT_RE)) pushUnique(gluedTexts, seenG, c.el, m[0]);
		for (const m of t.matchAll(COMMA_RE)) pushUnique(commaGluedTexts, seenC, c.el, m[0]);
	}
	for (let i = 0; i + 1 < c.kids.length; i += 1) {
		scanAdjacentPair(c.el, c.kids[i], c.kids[i + 1], gluedTexts, commaGluedTexts, seenG, seenC);
	}
}

function scoreGluedAndLeaks(
	allLeakCandidates: Array<{ el: string; fullText: string; directTexts: string[] }>,
	textContainers: Array<{ el: string; rawTextNodes: string[]; kids: Array<{ text: string; start: BoxEdge | null; end: BoxEdge | null }> }>
) {
	const leakedLiterals: Array<{ el: string; token: string; text: string }> = [];
	for (const c of allLeakCandidates) {
		if (leakedLiterals.length >= 4) break;
		const hit = c.directTexts.map((t) => LEAKED_LIT_RE.exec(t)).find(Boolean);
		if (hit) leakedLiterals.push({ el: c.el, token: hit[0], text: c.fullText });
	}
	const gluedTexts: GluedEntry[] = [], commaGluedTexts: GluedEntry[] = [];
	const seenG = new Set<string>(), seenC = new Set<string>();
	for (const c of textContainers) scanTextContainer(c, gluedTexts, commaGluedTexts, seenG, seenC);
	return { gluedTexts, commaGluedTexts, leakedLiterals };
}

async function collectLeakCandidates(page: Page, part: string) {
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
		return Array.from(root.querySelectorAll('*'))
			.filter((el) => vis(el) && !el.closest('code, pre, script, style'))
			.map((el) => ({
				el: tagCls(el),
				fullText: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160),
				directTexts: Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => (n.textContent || '').trim()).filter(Boolean)
			}))
			.filter((x) => x.directTexts.length > 0);
	}, part);
}

async function collectTextContainers(page: Page, part: string) {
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
		return Array.from(root.querySelectorAll('p,span,div,li,a,button,h1,h2,h3,h4,dd,dt,small,strong'))
			.filter((el) => vis(el) && !el.closest('code, pre'))
			.map((el) => {
				const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
				const childNodes = Array.from(el.childNodes);
				return {
					el: `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`,
					rawTextNodes: childNodes.filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? ''),
					kids: childNodes.map((n) => ({
						isText: n.nodeType === Node.TEXT_NODE,
						isEl: n.nodeType === Node.ELEMENT_NODE,
						text: n.textContent ?? '',
						rects: rectsOf(n)
					}))
				};
			});
	}, part);
	return raw.map((c) => ({
		el: c.el,
		rawTextNodes: c.rawTextNodes,
		kids: c.kids
			.filter((k) => (k.isText ? k.text.length > 0 : k.isEl && k.rects.length > 0 && k.text.trim().length > 0))
			.map((k) => ({ text: k.text, start: k.rects[0] ?? null, end: k.rects[k.rects.length - 1] ?? null }))
	}));
}

export async function collectGluedAndLeakMetrics(page: Page, part: string) {
	const [allLeakCandidates, textContainers] = await Promise.all([
		collectLeakCandidates(page, part),
		collectTextContainers(page, part)
	]);
	return scoreGluedAndLeaks(allLeakCandidates, textContainers);
}

function scoreBusyAndGaps(raw: {
	busyNodes: Array<{ el: string; text: string; isBtn: boolean; ariaBusy: boolean; childCount: number }>;
	groups: Array<Array<SiblingRowInfo & { el: string; text: string; top: number; bottom: number; isAct: boolean; isNote: boolean; isPDiv: boolean }>>;
}) {
	const busyIndicators: Array<{ el: string; text: string }> = [];
	let hasSuccessNotice = false;
	for (const n of raw?.busyNodes ?? []) {
		if (n.ariaBusy || (n.isBtn && BUSY_RE.test(n.text)) || (!n.isBtn && n.childCount === 0 && BUSY_RE.test(n.text))) {
			if (busyIndicators.length < 4) busyIndicators.push({ el: n.el, text: (n.text || 'aria-busy=true').slice(0, 40) });
		}
		if (!n.isBtn && n.childCount <= 1 && SUCCESS_RE.test(n.text)) hasSuccessNotice = true;
	}
	return { busyIndicators, hasSuccessNotice, tightFormSiblingGaps: scoreTightSiblingGaps(raw?.groups ?? [], SUCCESS_RE) };
}

export async function collectBusyAndSiblingGapMetrics(page: Page, part: string) {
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
		const clsOf = (el: Element) => (typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '');
		const tagCls = (el: Element) => `<${el.tagName.toLowerCase()}${clsOf(el) ? '.' + clsOf(el) : ''}>`;
		const busyNodes = Array.from(root.querySelectorAll('button,[role="button"],[aria-busy="true"],p,div,span')).filter(vis).map((el) => ({
			el: tagCls(el), text: txt(el), isBtn: el.matches('button,[role="button"]'), ariaBusy: el.getAttribute('aria-busy') === 'true', childCount: el.children.length
		}));
		const actSel = '[role="alert"],[role="status"],.ask-confirm,.ny-actions,.error-note,.sent-note,.sent-link,.notice,.banner,.confirm,.actions,button,form,[data-part]';
		const noteSel = '[role="alert"],[role="status"],.ask-confirm,.error-note,.sent-note,.notice,.banner,.confirm';
		const rowInfo = (el: Element, parentBg: string) => {
			const cs = getComputedStyle(el), r = el.getBoundingClientRect();
			const bw = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map((v) => parseFloat(v) || 0);
			const rTop = Math.max(parseFloat(cs.borderTopLeftRadius) || 0, parseFloat(cs.borderTopRightRadius) || 0);
			const rBot = Math.max(parseFloat(cs.borderBottomLeftRadius) || 0, parseFloat(cs.borderBottomRightRadius) || 0);
			const bg = cs.backgroundColor, opaque = bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent';
			const hasOwnRoundedFrame = rTop >= 4 && rBot >= 4 && ((bw[0] > 0 && bw[1] > 0 && bw[2] > 0 && bw[3] > 0) || (cs.boxShadow !== 'none' && Boolean(cs.boxShadow)) || (opaque && bg !== parentBg));
			const hasDividerBorder = (bw[0] > 0 || bw[2] > 0) && !(bw[1] > 0 && bw[3] > 0);
			return { tag: el.tagName, cls: clsOf(el), width: r.width, height: r.height, hasDividerBorder, hasOwnRoundedFrame, isAlertOrNotice: el.matches(noteSel), hasBox: opaque && (bw[0] > 0 || bw[2] > 0) };
		};
		const groups = Array.from(root.querySelectorAll('form,section.ny-card,section[data-field],article,ul,ol,[role="list"],.cards,.list,[data-part] > section,[data-part] > form')).filter(vis).map((box) => {
			const parentBg = getComputedStyle(box).backgroundColor;
			return Array.from(box.children).filter((c) => vis(c) && c.getBoundingClientRect().width >= 40 && c.getBoundingClientRect().height >= 12).map((c) => {
				const r = c.getBoundingClientRect(), info = rowInfo(c, parentBg);
				return { ...info, el: tagCls(c), text: txt(c), top: r.top, bottom: r.bottom, isAct: c.matches(actSel) || Boolean(c.querySelector('button,[role="button"],[role="alert"],[role="status"]')) || info.hasBox, isNote: info.isAlertOrNotice || (info.hasBox && !c.matches('article,li,ul,ol')), isPDiv: c.matches('p,div') };
			});
		});
		return { busyNodes, groups };
	}, part);
	return scoreBusyAndGaps(raw);
}
