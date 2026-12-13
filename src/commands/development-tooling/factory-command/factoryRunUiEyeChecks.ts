// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';

export type EyeBox = { top: number; left: number; right: number; bottom: number; width: number; height: number };

export type RenderedDomSnapshot = {
	isShell: boolean;
	viewport: { width: number; height: number };
	rootText: string;
	rootRect: EyeBox;
	firstContentTop: number | null;
	h1s: Array<{ text: string; visible: boolean }>;
	headings: Array<{ tag: string; text: string; visible: boolean }>;
	cards: Array<{ titleText: string; bodyText: string; outsideControls: string[] }>;
	looseIconsOrButtons: number;
	clippedTexts: Array<{ text: string; scrollW: number; clientW: number }>;
	countLabels: Array<{ text: string; count: number }>;
	emptyOptionalElements?: string[];
	visibleItemCount: number;
	sectionTexts: string[];
};

export type EyeReviewExpectation = {
	expectedSections: string[];
	omitted?: readonly string[];
	componentKind?: 'page' | 'heading' | 'card' | 'shell';
	expectedTitle?: string;
};

const ISO_DATE_RE = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?\b/;
const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const normLow = (s: string) => norm(s).toLowerCase();

/** Extract expected visible section headings/actions from an approved design HTML string. */
export function extractDesignSections(
	designHtml: string,
	omitted: readonly string[] = []
): EyeReviewExpectation {
	const clean = designHtml.replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi, ' ');
	const sections = new Set<string>();
	const tagRe = /<(h2|h3|button)\b[^>]*>([\s\S]*?)<\/\1>/gi;
	for (let m = tagRe.exec(clean); m; m = tagRe.exec(clean)) {
		const text = norm(m[2].replace(/<[^>]+>/g, ' '));
		if (text && text.length <= 60 && !/^\d+$/.test(text)) sections.add(text);
	}
	return { expectedSections: [...sections], omitted };
}

function headingIssues(snap: RenderedDomSnapshot, spec?: EyeReviewExpectation): string[] {
	if (snap.isShell || spec?.componentKind === 'shell') return [];
	const issues: string[] = [];
	const visibleH1s = snap.h1s.filter((h) => h.visible && norm(h.text).length > 0);
	if (!visibleH1s.length) {
		issues.push('Missing <h1> with page title');
		return issues;
	}
	const title = normLow(visibleH1s[0].text);
	if (spec?.expectedTitle && !title.includes(normLow(spec.expectedTitle))) {
		issues.push(`Visible <h1> ("${norm(visibleH1s[0].text)}") does not match expected title "${spec.expectedTitle}"`);
	}
	if (visibleH1s.length > 1 && visibleH1s.some((h, i) => i > 0 && normLow(h.text) === title)) {
		issues.push(`Duplicate page title "${norm(visibleH1s[0].text)}" shown twice`);
		return issues;
	}
	const dupHeadings = snap.headings.filter((h) => h.visible && normLow(h.text) === title);
	if (dupHeadings.length > 1) {
		issues.push(`Duplicate page title "${norm(visibleH1s[0].text)}" shown twice`);
	}
	return issues;
}

function cardAndControlIssues(snap: RenderedDomSnapshot): string[] {
	const issues: string[] = [];
	for (const card of snap.cards) {
		if (!norm(card.titleText)) {
			issues.push('Rendered card without a title');
			break;
		}
	}
	for (const card of snap.cards) {
		if (card.outsideControls.length) {
			issues.push(`Icons or buttons extend outside card (${card.outsideControls.slice(0, 3).join(', ')})`);
			break;
		}
	}
	if (!snap.isShell && snap.cards.length > 0 && snap.looseIconsOrButtons > 0) {
		issues.push(`Found ${snap.looseIconsOrButtons} loose icons or buttons outside their card`);
	}
	return issues;
}

function countAndGapIssues(snap: RenderedDomSnapshot, spec?: EyeReviewExpectation): string[] {
	if (snap.isShell || spec?.componentKind === 'shell') return [];
	const issues: string[] = [];
	if (spec?.componentKind === 'heading') {
		if (snap.viewport.height > 0 && snap.rootRect.height > snap.viewport.height * 0.6) {
			issues.push(
				`Heading component stretched to viewport height (${Math.round(snap.rootRect.height)}px in ${snap.viewport.height}px viewport); size to content only`
			);
		}
		return issues;
	}
	for (const entry of snap.countLabels) {
		if (entry.count > 0 && snap.visibleItemCount !== entry.count) {
			issues.push(
				`Count mismatch: "${entry.text}" indicates ${entry.count} items but ${snap.visibleItemCount} are visible`
			);
			break;
		}
	}
	if (snap.firstContentTop !== null && snap.firstContentTop - snap.rootRect.top > 180) {
		const gap = Math.round(snap.firstContentTop - snap.rootRect.top);
		issues.push(`Large empty gap / layout shift (${gap}px) above main page content`);
	}
	return issues;
}

function sectionIssues(snap: RenderedDomSnapshot, spec?: EyeReviewExpectation): string[] {
	if (snap.isShell || !spec?.expectedSections.length) return [];
	const omitted = new Set((spec.omitted ?? []).map(normLow));
	const present = snap.sectionTexts.map(normLow);
	const rootLow = normLow(snap.rootText);
	const missing: string[] = [];
	for (const sec of spec.expectedSections) {
		const key = normLow(sec);
		if (omitted.has(key)) continue;
		if (!present.some((t) => t.includes(key)) && !rootLow.includes(key)) missing.push(sec);
	}
	return missing.length ? [`Missing design sections: ${missing.slice(0, 6).join(', ')}`] : [];
}

/** Deterministic hard DOM eye-review checks for pages and shell. */
export function auditRenderedDomIssues(
	snap: RenderedDomSnapshot,
	spec?: EyeReviewExpectation
): string[] {
	const issues: string[] = [];
	if (!snap.isShell && norm(snap.rootText).length < 2) {
		issues.push('Empty page or content area (no visible text rendered)');
	}
	issues.push(...headingIssues(snap, spec));
	issues.push(...cardAndControlIssues(snap));
	const isoMatch = ISO_DATE_RE.exec(snap.rootText);
	if (isoMatch) issues.push(`Raw ISO date rendered in visible text (${isoMatch[0]})`);
	if (snap.clippedTexts.length) {
		const sample = snap.clippedTexts[0];
		issues.push(`Cut-off text clipped horizontally ("${sample.text.slice(0, 40)}", ${sample.scrollW}px > ${sample.clientW}px)`);
	}
	if (snap.emptyOptionalElements?.length) {
		issues.push(
			`Empty optional element rendered visibly (${snap.emptyOptionalElements.slice(0, 3).join(', ')}) with no value; omit empty pills/badges/optional elements with {#if ...}`
		);
	}
	issues.push(...countAndGapIssues(snap, spec));
	issues.push(...sectionIssues(snap, spec));
	return issues;
}

/** Collect a structured DOM snapshot inside Playwright for hard eye-review checks. */
export async function collectRenderedDomSnapshot(
	page: Page,
	part: string,
	isShell: boolean
): Promise<RenderedDomSnapshot> {
	return page.evaluate(
		({ partName, shell }) => {
			const root =
				(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
				(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
				document.body;
			const vis = (el: Element) => {
				const r = el.getBoundingClientRect();
				return (
					el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
					r.width > 0 &&
					r.height > 0
				);
			};
			const txt = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
			const rectOf = (el: Element) => {
				const r = el.getBoundingClientRect();
				return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
			};
			const h1s = Array.from(root.querySelectorAll('h1')).map((el) => ({ text: txt(el), visible: vis(el) }));
			const headings = Array.from(root.querySelectorAll('h1,h2,h3,[role="heading"]')).map((el) => ({
				tag: el.tagName.toLowerCase(),
				text: txt(el),
				visible: vis(el)
			}));
			const cardEls = Array.from(root.querySelectorAll('article,.hx-card,.ny-tile,[data-card]')).filter(vis);
			const cards = cardEls.map((card) => {
				const cr = card.getBoundingClientRect();
				const titleEl = card.querySelector('h1,h2,h3,h4,[data-card-title],strong');
				const titleText = titleEl && vis(titleEl) ? txt(titleEl) : '';
				const outsideControls: string[] = [];
				for (const ctrl of Array.from(card.querySelectorAll('button,svg')).filter(vis)) {
					const br = ctrl.getBoundingClientRect();
					if (br.left < cr.left - 4 || br.right > cr.right + 4 || br.top < cr.top - 4 || br.bottom > cr.bottom + 4) {
						outsideControls.push(ctrl.tagName.toLowerCase());
					}
				}
				return { titleText, bodyText: txt(card), outsideControls };
			});
			const looseIconsOrButtons = Array.from(root.querySelectorAll('svg')).filter((svg) => {
				if (!vis(svg) || cardEls.some((c) => c.contains(svg))) return false;
				return !svg.closest('a,button,header,nav,[data-brand-mark],.ny-project-identity,.ny-identity,.ny-glyph--mark');
			}).length;
			const clippedTexts: Array<{ text: string; scrollW: number; clientW: number }> = [];
			for (const el of Array.from(root.querySelectorAll('span,p,h1,h2,h3,h4,a,button,div,li')).filter(vis)) {
				const cs = getComputedStyle(el);
				const t = txt(el);
				const clipped = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
				const isSrOnly =
					cs.position === 'absolute' && el.clientWidth <= 1 && el.clientHeight <= 1 && clipped;
				if (!isSrOnly && t && clipped && el.scrollWidth > el.clientWidth + 2) {
					clippedTexts.push({ text: t, scrollW: Math.round(el.scrollWidth), clientW: Math.round(el.clientWidth) });
				}
			}
			const countLabels: Array<{ text: string; count: number }> = [];
			for (const el of Array.from(root.querySelectorAll('.hx-pill,[role="tab"],span,strong')).filter(vis)) {
				if (cardEls.some((c) => c.contains(el))) continue;
				const t = txt(el);
				const m = /^(\d+)\s+(?:apps?|items?|tasks?|agents?|projects?|plans?|runs?|reminders?|requests?)$/i.exec(t)
					?? /^(?:apps?|tasks?|agents?|projects?|plans?|runs?|reminders?|requests?)\s+(\d+)$/i.exec(t)
					?? (el.classList.contains('hx-pill') ? /^(\d+)$/.exec(t) : null);
				if (m) countLabels.push({ text: t, count: Number(m[1]) });
			}
			const emptyOptionalElements: string[] = [];
			for (const el of Array.from(root.querySelectorAll('.hx-pill,.pill,.badge,.chip,.tag,[data-field]')).filter(vis)) {
				const tag = el.tagName.toLowerCase();
				if (['input', 'textarea', 'select', 'svg', 'img', 'main', 'ul', 'ol'].includes(tag)) continue;
				if (txt(el).length > 0 || el.querySelector('svg,img,input,button,article')) continue;
				const cs = getComputedStyle(el);
				if (cs.position === 'absolute' && el.clientWidth <= 1 && el.clientHeight <= 1) continue;
				const hasBg = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent';
				const hasBorder = parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0;
				if (hasBg || hasBorder) {
					const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/)[0]}` : '';
					emptyOptionalElements.push(`${tag}${cls}`);
				}
			}
			const firstEl = Array.from(root.querySelectorAll('h1,h2,a,p,article,section,header')).find(
				(el) => vis(el) && txt(el).length > 0
			);
			const sectionTexts = Array.from(root.querySelectorAll('h1,h2,h3,button,[role="tab"],[role="heading"]'))
				.filter(vis)
				.map(txt)
				.filter(Boolean);
			return {
				isShell: shell,
				viewport: { width: window.innerWidth, height: window.innerHeight },
				rootText: txt(root),
				rootRect: rectOf(root),
				firstContentTop: firstEl ? firstEl.getBoundingClientRect().top : null,
				h1s,
				headings,
				cards,
				looseIconsOrButtons,
				clippedTexts,
				countLabels,
				emptyOptionalElements,
				visibleItemCount: cardEls.length,
				sectionTexts
			};
		},
		{ partName: part, shell: isShell }
	);
}
