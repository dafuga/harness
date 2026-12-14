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
	visibleNavItems?: string[];
	visibleButtons?: string[];
	activeNavItems?: string[];
	h1Rect?: EyeBox | null;
	headingRowLeft?: number | null;
	firstContentRect?: EyeBox | null;
	titleToContentGap?: number | null;
	h1OverlapElement?: string | null;
	emptyStateBodyText?: string;
	firstVisibleTopGap?: number | null;
	maxPreH1Gap?: number;
	overlappingTexts?: Array<{ a: string; b: string }>;
	rootBoxStyle?: { paddingTop: number; marginTop: number; verticallyCentered: boolean };
	lowContrastControls?: Array<{ tag: string; text: string; ratio: number; fg: string; bg: string }>;
	narrowWrappedTexts?: Array<{ el: string; text: string; width: number; lines: number; fontSize: number }>;
	invalidHrefs?: Array<{ text: string; href: string }>;
	bodyFontFamily?: string;
	unresolvedHxTokens?: string[];
	brokenImages?: Array<{ selector?: string; src: string; alt: string; reason?: string }>;
	roundedBoxOverflows?: Array<{ el: string; text: string; textW: number; boxW: number }>;
	asymmetricMargins?: Array<{ el: string; leftMargin: number; rightMargin: number }>;
	gluedTexts?: Array<{ el: string; text: string }>;
	leakedLiterals?: Array<{ el: string; token: string; text: string }>;
	commaGluedTexts?: Array<{ el: string; text: string }>;
	busyIndicators?: Array<{ el: string; text: string }>;
	hasSuccessNotice?: boolean;
	tightFormSiblingGaps?: Array<{ prev: string; next: string; gap: number }>;
	emptyTableColumns?: Array<{ header: string; rows: number }>;
	emptyTableCells?: Array<{ header: string; row: number }>;
	duplicateStatusWords?: Array<{ el: string; text: string }>;
};

export type EyeReviewExpectation = {
	expectedSections: string[];
	expectedNavItems?: string[];
	expectedButtons?: string[];
	requireActiveNav?: boolean;
	requireFlushRoot?: boolean;
	omitted?: readonly string[];
	componentKind?: 'page' | 'heading' | 'card' | 'shell';
	expectedTitle?: string;
	state?: string;
	fixtureProps?: Record<string, unknown>;
};

function collectFixtureStringValues(value: unknown, out: Set<string>, depth = 0): void {
	if (depth > 8 || value === null || value === undefined) return;
	if (typeof value === 'string') {
		const trimmed = value.replace(/\s+/g, ' ').trim();
		if (trimmed) out.add(trimmed);
		return;
	}
	if (Array.isArray(value)) {
		for (const item of value) collectFixtureStringValues(item, out, depth + 1);
		return;
	}
	if (typeof value === 'object') {
		for (const v of Object.values(value as Record<string, unknown>)) {
			collectFixtureStringValues(v, out, depth + 1);
		}
	}
}

const ISO_DATE_RE = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?\b/;
const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const normLow = (s: string) => norm(s).toLowerCase();

/** Extract expected visible section headings, nav items, and buttons from an approved design HTML string. */
export function extractDesignSections(
	designHtml: string,
	omitted: readonly string[] = []
): EyeReviewExpectation {
	const clean = designHtml.replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi, ' ');
	const sections = new Set<string>();
	const navItems = new Set<string>();
	const buttons = new Set<string>();
	const navRe = /<nav\b[^>]*>([\s\S]*?)<\/nav>/gi;
	for (let nm = navRe.exec(clean); nm; nm = navRe.exec(clean)) {
		const itemRe = /<(?:a|button)\b[^>]*>([\s\S]*?)<\/(?:a|button)>/gi;
		for (let im = itemRe.exec(nm[1]); im; im = itemRe.exec(nm[1])) {
			const text = norm(im[1].replace(/<[^>]+>/g, ' '));
			if (text && text.length <= 60 && !/^\d+$/.test(text)) navItems.add(text);
		}
	}
	const withoutNav = clean.replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, ' ');
	const tagRe = /<(h2|h3|button)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
	for (let m = tagRe.exec(withoutNav); m; m = tagRe.exec(withoutNav)) {
		const tag = m[1].toLowerCase();
		const attrs = m[2] ?? '';
		const text = norm(m[3].replace(/<[^>]+>/g, ' '));
		if (!text || text.length > 60 || /^\d+$/.test(text)) continue;
		if (tag === 'button') {
			if (/\bid=["']account-btn["']|\bclass=["'][^"']*\bacct-btn\b/i.test(attrs)) continue;
			if (/^[A-Za-z]$/.test(text)) continue;
			buttons.add(text);
		}
		sections.add(text);
	}
	return {
		expectedSections: [...sections],
		...(navItems.size ? { expectedNavItems: [...navItems] } : {}),
		...(buttons.size ? { expectedButtons: [...buttons] } : {}),
		omitted
	};
}

function headingIssues(snap: RenderedDomSnapshot, spec?: EyeReviewExpectation): string[] {
	if (snap.isShell || spec?.componentKind === 'shell') return [];
	if (spec?.componentKind === 'card') {
		if (snap.h1s.length > 0) {
			return [
				`Non-page component must not render <h1> (found ${snap.h1s.length}, including hidden ones); use <h2> or <h3> for card titles`
			];
		}
		return [];
	}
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
		const title = norm(card.titleText);
		if (!title) {
			issues.push('Rendered card without a title');
			break;
		}
		if (/^no screenshot yet$/i.test(title)) {
			issues.push(`Placeholder "${title}" used as card title`);
			break;
		}
	}
	for (const card of snap.cards) {
		if (card.outsideControls.length) {
			issues.push(`Content or controls overflow/clip outside card (${card.outsideControls.slice(0, 3).join(', ')})`);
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

function headingAlignmentIssues(snap: RenderedDomSnapshot, spec?: EyeReviewExpectation): string[] {
	if (
		snap.isShell ||
		spec?.componentKind === 'shell' ||
		spec?.componentKind === 'heading' ||
		spec?.componentKind === 'card'
	)
		return [];
	const issues: string[] = [];
	const vp = `${snap.viewport.width}x${snap.viewport.height}`;
	if (snap.h1Rect && snap.firstContentRect) {
		const headingLeft =
			typeof snap.headingRowLeft === 'number' ? snap.headingRowLeft : snap.h1Rect.left;
		const diffLeft = Math.abs(headingLeft - snap.firstContentRect.left);
		if (diffLeft > 2) {
			const label = typeof snap.headingRowLeft === 'number' ? 'heading row left' : '<h1> left';
			issues.push(
				`Heading alignment mismatch at ${vp}: ${label} (${Math.round(headingLeft)}px) differs from first card/list left (${Math.round(snap.firstContentRect.left)}px) by ${Math.round(diffLeft)}px (must match within 2px)`
			);
		}
	}
	if (snap.h1OverlapElement) {
		issues.push(
			`Heading <h1> glyphs overlapped or clipped by ${snap.h1OverlapElement} at ${vp}; add vertical spacing so nothing touches or covers the heading`
		);
	}
	if (
		snap.titleToContentGap !== null &&
		snap.titleToContentGap !== undefined &&
		snap.titleToContentGap < 16
	) {
		issues.push(
			`Title block touches content below at ${vp} (gap=${snap.titleToContentGap}px < 16px); add at least 16px vertical spacing between the heading block and the first content below it`
		);
	}
	if (snap.viewport.width <= 640 && snap.firstVisibleTopGap !== null && snap.firstVisibleTopGap !== undefined && snap.firstVisibleTopGap > 48) {
		issues.push(
			`Excessive top spacing above first element on phone (${snap.firstVisibleTopGap}px > 48px); remove outer top padding so the layout owns spacing`
		);
	}
	if (spec?.requireFlushRoot && snap.rootBoxStyle) {
		const { paddingTop, marginTop, verticallyCentered } = snap.rootBoxStyle;
		if (paddingTop > 4 || marginTop > 4) {
			issues.push(
				`Page root adds outer top spacing (padding-top=${paddingTop}px, margin-top=${marginTop}px); set padding:0 and margin:0 on the page root so the layout owns spacing`
			);
		}
		if (verticallyCentered) {
			issues.push(
				'Page root vertically centers content (justify-content: center); align page content to flex-start so the title starts at the top'
			);
		}
		if (snap.firstVisibleTopGap !== null && snap.firstVisibleTopGap !== undefined && snap.firstVisibleTopGap > 32) {
			issues.push(
				`First visible element starts too far below page root at ${vp} (${snap.firstVisibleTopGap}px > 32px); remove margin-top: auto or outer top spacing so content starts at the top`
			);
		}
		if (snap.maxPreH1Gap !== undefined && snap.maxPreH1Gap > 32) {
			issues.push(
				`Excessive vertical gap between elements above <h1> at ${vp} (${snap.maxPreH1Gap}px > 32px)`
			);
		}
	}
	return issues;
}

function navigationAndButtonIssues(snap: RenderedDomSnapshot, spec?: EyeReviewExpectation): string[] {
	if (!spec) return [];
	const issues: string[] = [];
	const omitted = new Set((spec.omitted ?? []).map(normLow));
	const vp = `${snap.viewport.width}x${snap.viewport.height}`;
	if (spec.expectedNavItems?.length) {
		const presentNav = new Set((snap.visibleNavItems ?? []).map(normLow));
		const missingNav = spec.expectedNavItems.filter(
			(item) => !omitted.has(normLow(item)) && !presentNav.has(normLow(item))
		);
		if (missingNav.length) {
			issues.push(`Missing visible navigation items at ${vp}: ${missingNav.slice(0, 8).join(', ')}`);
		}
	}
	if (spec.expectedButtons?.length) {
		const presentBtns = new Set((snap.visibleButtons ?? []).map(normLow));
		const missingBtns = spec.expectedButtons.filter(
			(btn) => !omitted.has(normLow(btn)) && !presentBtns.has(normLow(btn))
		);
		if (missingBtns.length) {
			issues.push(`Missing or mismatched visible buttons at ${vp}: ${missingBtns.slice(0, 6).join(', ')}`);
		}
	}
	if (spec.requireActiveNav && (snap.visibleNavItems?.length ?? 0) > 0 && !(snap.activeNavItems?.length ?? 0)) {
		issues.push(`No active navigation item marked with aria-current="page" or .is-active at ${vp}`);
	}
	return issues;
}

const STRESS_NAME = 'Alexandra Maximiliano-Vance';
const STRESS_HOST = 'Primary MacBook Pro';
const STRESS_TITLE =
	'Coordinate cross-workspace verification and release readiness across all active pipelines!';

function stressValueForKey(key: string, value: unknown): unknown {
	if (typeof value === 'string') {
		const k = key.toLowerCase();
		if (/(?:host|computer|machine|device|node)/.test(k)) return STRESS_HOST;
		if (/(?:title|tasklabel|question|summary|headline|subject)/.test(k)) return STRESS_TITLE;
		if (/(?:name|agent|author|assignee|owner|user|person)/.test(k)) return STRESS_NAME;
		return value;
	}
	if (Array.isArray(value)) return value.map((item) => stressValueForKey(key, item));
	if (value && typeof value === 'object') {
		const out: Record<string, unknown> = {};
		for (const [childKey, childVal] of Object.entries(value as Record<string, unknown>)) {
			out[childKey] = stressValueForKey(childKey, childVal);
		}
		return out;
	}
	return value;
}

/** Produce a long-value stress copy of populated card/page props (~28 char names, Primary MacBook Pro, 90 char titles). */
export function buildCardStressProps(props: Record<string, unknown>): Record<string, unknown> {
	return stressValueForKey('', props) as Record<string, unknown>;
}

/** Stress-pass hard check: checks ONLY overflow and text overlap (no judge, no count/section rules). */
export function auditStressOverflowIssues(snap: RenderedDomSnapshot): string[] {
	const issues: string[] = [];
	const vp = `${snap.viewport.width}x${snap.viewport.height}`;
	for (const card of snap.cards) {
		if (card.outsideControls.length) {
			issues.push(
				`Stress sample overflow outside card inner edge at ${vp} (${card.outsideControls.slice(0, 3).join(', ')})`
			);
			break;
		}
	}
	if (snap.clippedTexts.length) {
		const s = snap.clippedTexts[0];
		issues.push(`Stress sample text clipped at ${vp} ("${s.text.slice(0, 32)}", ${s.scrollW}px > ${s.clientW}px)`);
	}
	if (snap.overlappingTexts?.length) {
		const o = snap.overlappingTexts[0];
		issues.push(`Stress sample overlapping text at ${vp}: "${o.a.slice(0, 28)}" overlaps "${o.b.slice(0, 28)}"`);
	}
	if (snap.roundedBoxOverflows?.length) {
		const b = snap.roundedBoxOverflows[0];
		issues.push(`Stress sample text overflows rounded box ${b.el} at ${vp} ("${b.text.slice(0, 24)}")`);
	}
	return issues;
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
	if (
		spec?.state === 'empty' &&
		!snap.isShell &&
		spec?.componentKind === 'page' &&
		snap.emptyStateBodyText !== undefined
	) {
		const body = norm(snap.emptyStateBodyText);
		const words = body.split(/\s+/).filter(Boolean);
		if (body.length < 10 || words.length < 2) {
			issues.push(
				'Empty state shows no visible explanation sentence (render a visible message stating there is nothing yet)'
			);
		}
	}
	issues.push(...headingIssues(snap, spec));
	issues.push(...cardAndControlIssues(snap));
	const isoMatch = ISO_DATE_RE.exec(snap.rootText);
	if (isoMatch) issues.push(`Raw ISO date rendered in visible text (${isoMatch[0]})`);
	if (snap.clippedTexts.length) {
		const sample = snap.clippedTexts[0];
		issues.push(`Cut-off text clipped horizontally ("${sample.text.slice(0, 40)}", ${sample.scrollW}px > ${sample.clientW}px)`);
	}
	if (snap.narrowWrappedTexts?.length) {
		const w = snap.narrowWrappedTexts[0];
		const vp = `${snap.viewport.width}x${snap.viewport.height}`;
		issues.push(
			`Text wrapped in too-narrow box on ${w.el} ("${w.text.slice(0, 30)}", width=${w.width}px, ~${w.lines} lines at ${w.fontSize}px font) at ${vp}; use one label/value pair per row or minmax(0, 1fr) value column`
		);
	}
	if (snap.overlappingTexts?.length) {
		const sample = snap.overlappingTexts[0];
		const vp = `${snap.viewport.width}x${snap.viewport.height}`;
		issues.push(
			`Overlapping text at ${vp}: "${sample.a.slice(0, 30)}" overlaps "${sample.b.slice(0, 30)}" (fix layout/grid/dd margin:0 and card min-height so painted text never overlaps)`
		);
	}
	if (snap.lowContrastControls?.length) {
		const c = snap.lowContrastControls[0];
		const vp = `${snap.viewport.width}x${snap.viewport.height}`;
		issues.push(
			`Low text contrast on ${c.tag} "${c.text.slice(0, 30)}" at ${vp}: ${c.ratio}:1 (${c.fg} on ${c.bg}, minimum 4.5:1)`
		);
	}
	if (snap.emptyOptionalElements?.length) {
		issues.push(
			`Empty optional element rendered visibly (${snap.emptyOptionalElements.slice(0, 3).join(', ')}) with no value; omit empty pills/badges/optional elements with {#if ...}`
		);
	}
	if (snap.invalidHrefs?.length) {
		const bad = snap.invalidHrefs[0];
		issues.push(
			`Unresolved template or invalid href on link "${bad.text.slice(0, 30)}" (href="${bad.href}"); bind real record IDs instead of literal :param, undefined, or null`
		);
	}
	if (snap.bodyFontFamily && /\btimes(?:\s+new\s+roman)?\b|^serif$/i.test(snap.bodyFontFamily.trim())) {
		issues.push(
			`Missing Hub app stylesheet: body text rendered with browser default serif font ("${snap.bodyFontFamily}") instead of the shared app sans-serif font`
		);
	}
	if (snap.unresolvedHxTokens?.length) {
		issues.push(
			`Missing Hub app stylesheet or unresolved design tokens (${snap.unresolvedHxTokens.slice(0, 4).join(', ')})`
		);
	}
	if (snap.brokenImages?.length) {
		const vp = `${snap.viewport.width}x${snap.viewport.height}`;
		for (const img of snap.brokenImages) {
			const sel = img.selector || 'img';
			const srcLabel = img.src ? `src="${img.src}"` : 'src="" (missing)';
			const reason = img.reason || 'naturalWidth=0';
			issues.push(
				`Broken or unloaded image at ${vp}: ${sel} ${srcLabel} (${reason}); every visible <img> must have a valid src and be loaded (complete && naturalWidth > 0) at capture time`
			);
		}
	}
	if (snap.roundedBoxOverflows?.length) {
		const b = snap.roundedBoxOverflows[0];
		const vp = `${snap.viewport.width}x${snap.viewport.height}`;
		issues.push(
			`Text overflows rounded/circle box ${b.el} at ${vp} ("${b.text.slice(0, 24)}", text=${b.textW}px > box=${b.boxW}px); keep avatar/pill text within its box`
		);
	}
	if (!snap.isShell && spec?.componentKind === 'page' && snap.viewport.width <= 800 && snap.asymmetricMargins?.length) {
		const m = snap.asymmetricMargins[0];
		const vp = `${snap.viewport.width}x${snap.viewport.height}`;
		issues.push(
			`Asymmetric page margins on ${m.el} at ${vp} (left=${m.leftMargin}px, right=${m.rightMargin}px, diff=${Math.abs(m.leftMargin - m.rightMargin)}px > 4px); keep left and right content margins balanced`
		);
	}
	if (snap.leakedLiterals?.length) {
		const fixtureStrings = new Set<string>();
		if (spec?.fixtureProps) collectFixtureStringValues(spec.fixtureProps, fixtureStrings);
		const bad = snap.leakedLiterals.find(
			(l) => l.token === '[object Object]' || !fixtureStrings.has(norm(l.text))
		);
		if (bad) {
			const vp = `${snap.viewport.width}x${snap.viewport.height}`;
			issues.push(
				`Leaked literal "${bad.token}" rendered in ${bad.el} at ${vp} ("${bad.text.slice(0, 48)}"); never render raw booleans, undefined, null, or [object Object] as visible text`
			);
		}
	}
	if (snap.gluedTexts?.length) {
		const g = snap.gluedTexts[0];
		const vp = `${snap.viewport.width}x${snap.viewport.height}`;
		issues.push(
			`Glued words or number+word without separator on ${g.el} at ${vp} ("${g.text.slice(0, 40)}"); insert an explicit space or " · " separator`
		);
	}
	if (snap.commaGluedTexts?.length) {
		const g = snap.commaGluedTexts[0];
		const vp = `${snap.viewport.width}x${snap.viewport.height}`;
		issues.push(
			`Missing space after comma on ${g.el} at ${vp} ("${g.text.slice(0, 40)}"); Svelte trims whitespace inside template blocks—build comma-separated lists via a single expression like {items.map(...).join(', ')} or {', '}`
		);
	}
	const resolvedState = /^(?:sent|sentdirect|saved|submitted|done|complete|completed)$/i.test(
		(spec?.state ?? '').trim()
	);
	if (snap.busyIndicators?.length && (resolvedState || snap.hasSuccessNotice)) {
		const b = snap.busyIndicators[0];
		const vp = `${snap.viewport.width}x${snap.viewport.height}`;
		issues.push(
			`Busy indicator still visible after completion on ${b.el} at ${vp} ("${b.text.slice(0, 32)}"); end the busy state or hide/update the submit button once resolved`
		);
	}
	if (snap.tightFormSiblingGaps?.length) {
		const t = snap.tightFormSiblingGaps[0];
		const vp = `${snap.viewport.width}x${snap.viewport.height}`;
		issues.push(
			`Form/card sibling blocks touch or are too close (${t.prev} -> ${t.next}, gap=${t.gap}px < 12px) at ${vp}; add at least 12px vertical spacing between controls, strips, notices, and status text`
		);
	}
	if (snap.emptyTableColumns?.length) {
		const c = snap.emptyTableColumns[0];
		const vp = `${snap.viewport.width}x${snap.viewport.height}`;
		issues.push(
			`Empty table column "${c.header}" (${c.rows} empty rows) at ${vp}; populate real values or omit empty columns`
		);
	} else if (snap.emptyTableCells?.length) {
		const c = snap.emptyTableCells[0];
		const vp = `${snap.viewport.width}x${snap.viewport.height}`;
		issues.push(
			`Empty table cell in column "${c.header}" (row ${c.row}) at ${vp}; render a real value or explicit "—"`
		);
	}
	if (snap.duplicateStatusWords?.length) {
		const d = snap.duplicateStatusWords[0];
		const vp = `${snap.viewport.width}x${snap.viewport.height}`;
		issues.push(
			`Duplicate status word on ${d.el} at ${vp} ("${d.text.slice(0, 40)}"); render the status label once`
		);
	}
	issues.push(...countAndGapIssues(snap, spec));
	issues.push(...sectionIssues(snap, spec));
	issues.push(...headingAlignmentIssues(snap, spec));
	issues.push(...navigationAndButtonIssues(snap, spec));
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
			const cardSelector = 'article,.hx-card,.ny-tile,[data-card]';
			const cardEls = [
				...(root.matches(cardSelector) && vis(root) ? [root] : []),
				...Array.from(root.querySelectorAll(cardSelector)).filter(vis)
			];
			const cards = cardEls.map((card) => {
				const cr = card.getBoundingClientRect();
				const titleEl = card.querySelector('h1,h2,h3,h4,[data-card-title],.ny-q,.ny-title,[data-title],strong');
				const titleText = titleEl && vis(titleEl) ? txt(titleEl) : '';
				const outsideControls: string[] = [];
				const cardCs = getComputedStyle(card);
				const padL = parseFloat(cardCs.paddingLeft) || 0;
				const padR = parseFloat(cardCs.paddingRight) || 0;
				const padT = parseFloat(cardCs.paddingTop) || 0;
				const padB = parseFloat(cardCs.paddingBottom) || 0;
				const borL = parseFloat(cardCs.borderLeftWidth) || 0;
				const borR = parseFloat(cardCs.borderRightWidth) || 0;
				const borT = parseFloat(cardCs.borderTopWidth) || 0;
				const borB = parseFloat(cardCs.borderBottomWidth) || 0;
				const innerL = cr.left + borL + padL;
				const innerR = cr.right - borR - padR;
				const innerT = cr.top + borT + padT;
				const innerB = cr.bottom - borB - padB;
				if (
					(cardCs.overflowY === 'hidden' || cardCs.overflowY === 'clip') &&
					card.scrollHeight > card.clientHeight + 2
				) {
					outsideControls.push('card-clipped-y');
				}
				if (
					(cardCs.overflowX === 'hidden' || cardCs.overflowX === 'clip') &&
					card.scrollWidth > card.clientWidth + 2
				) {
					outsideControls.push('card-clipped-x');
				}
				for (const ctrl of Array.from(
					card.querySelectorAll('button,a,svg,p,span,h1,h2,h3,h4,div,time,dd,dt,small,strong,li')
				)) {
					const cs = getComputedStyle(ctrl);
					if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0) continue;
					const clippedSr =
						cs.position === 'absolute' &&
						ctrl.clientWidth <= 1 &&
						ctrl.clientHeight <= 1 &&
						(cs.overflowX === 'hidden' || cs.overflowX === 'clip');
					if (clippedSr) continue;
					const br = ctrl.getBoundingClientRect();
					if (
						br.width > 0 &&
						br.height > 0 &&
						(br.left < cr.left - 2 || br.right > cr.right + 2 || br.top < cr.top - 2 || br.bottom > cr.bottom + 2)
					) {
						outsideControls.push(ctrl.tagName.toLowerCase());
						continue;
					}
					for (const node of Array.from(ctrl.childNodes)) {
						if (node.nodeType !== Node.TEXT_NODE || !(node.textContent ?? '').trim()) continue;
						const range = document.createRange();
						range.selectNodeContents(node);
						for (const gr of Array.from(range.getClientRects())) {
							if (
								gr.width > 0 &&
								gr.height > 0 &&
								(gr.left < innerL - 1 || gr.right > innerR + 1 || gr.top < innerT - 1 || gr.bottom > innerB + 1)
							) {
								outsideControls.push(`text("${(node.textContent ?? '').trim().slice(0, 24)}")`);
								break;
							}
						}
					}
				}
				return { titleText, bodyText: txt(card), outsideControls };
			});
			const looseIconsOrButtons = Array.from(root.querySelectorAll('svg')).filter((svg) => {
				if (!vis(svg) || cardEls.some((c) => c.contains(svg))) return false;
				return !svg.closest('a,button,header,nav,[aria-disabled="true"],.ny-review,[data-brand-mark],.ny-project-identity,.ny-identity,.ny-glyph--mark');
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
			for (const el of Array.from(root.querySelectorAll('.hx-pill,.pill,.badge,.chip,.tag,.avatar,.circle,.dot,[data-field]')).filter(vis)) {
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
			const visibleNavItems = Array.from(root.querySelectorAll('nav a, nav button'))
				.filter(vis)
				.map(txt)
				.filter(Boolean);
			const visibleButtons = Array.from(root.querySelectorAll('button'))
				.filter((el) => vis(el) && !el.closest('nav') && el.id !== 'account-btn' && !el.classList.contains('acct-btn'))
				.map(txt)
				.filter(Boolean);
			const activeNavItems = Array.from(root.querySelectorAll('nav [aria-current="page"], nav .is-active'))
				.filter(vis)
				.map(txt)
				.filter(Boolean);
			const firstH1El = Array.from(root.querySelectorAll('h1')).find((el) => vis(el) && txt(el).length > 0);
			const h1TopRef = firstH1El ? firstH1El.getBoundingClientRect().top : -Infinity;
			const contentBlockCandidates = Array.from(
				root.querySelectorAll('section,article,.hx-card,.ny-tile,.card,[data-card],ul,ol,form,dl')
			).filter((el) => {
				if (!vis(el) || el.closest('header,nav')) return false;
				if (firstH1El && (el.contains(firstH1El) || firstH1El.contains(el))) return false;
				const r = el.getBoundingClientRect();
				return r.height > 12 && r.top >= h1TopRef - 4;
			});
			const outermostContentBlocks = contentBlockCandidates
				.filter((el, _i, arr) => !arr.some((other) => other !== el && other.contains(el)))
				.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
			const firstContentCardEl = outermostContentBlocks[0] ?? null;
			let titleToContentGap: number | null = null;
			let h1OverlapElement: string | null = null;
			if (firstH1El && !shell) {
				const h1r = firstH1El.getBoundingClientRect();
				const headingBlock =
					firstH1El.closest('header, [data-part="PageHeading"], .ny-head') ?? firstH1El;
				// Measure heading bottom from its visible painted children (h1/subtitle/pill), not transparent container padding-bottom
				const headingPaintedEls = [
					firstH1El,
					...Array.from(headingBlock.querySelectorAll('h1,h2,p,span,a,button,strong,small')).filter(
						(el) => vis(el) && txt(el).length > 0
					)
				];
				const headingBottom = Math.max(...headingPaintedEls.map((el) => el.getBoundingClientRect().bottom));
				const isVisiblyPaintedBox = (el: Element) => {
					const cs = getComputedStyle(el);
					const hasBg = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent';
					const hasBorder =
						parseFloat(cs.borderTopWidth) > 0 ||
						parseFloat(cs.borderLeftWidth) > 0 ||
						parseFloat(cs.borderBottomWidth) > 0;
					const hasDirectText = Array.from(el.childNodes).some(
						(n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim().length > 0
					);
					return hasBg || hasBorder || hasDirectText;
				};
				const belowCandidates = Array.from(
					root.querySelectorAll(
						'article,.hx-card,.ny-tile,.card,[data-card],ul,ol,.grid,.ny-grid,.hx-notice,.empty,.empty-state,[data-empty],[role="status"],[role="alert"],section,form,dl,table,p,h2,h3,a,button,span,li,dt,dd'
					)
				)
					.filter((el) => {
						if (!vis(el) || headingBlock.contains(el) || el.contains(firstH1El)) return false;
						if (el.closest('.ex-crumb, .ex-tabs, [role="tablist"], nav')) return false;
						if (!isVisiblyPaintedBox(el)) return false;
						const r = el.getBoundingClientRect();
						return r.height > 0 && r.bottom > h1r.top + 1;
					})
					.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
				for (const el of belowCandidates) {
					const r = el.getBoundingClientRect();
					const horizOverlap = Math.min(r.right, h1r.right) - Math.max(r.left, h1r.left);
					if (horizOverlap > 2 && r.top < h1r.bottom - 1 && r.bottom > h1r.top + 1) {
						const cls = typeof (el as HTMLElement).className === 'string'
							? (el as HTMLElement).className.trim().split(/\s+/)[0]
							: '';
						h1OverlapElement = `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`;
						break;
					}
				}
				const firstBelow = belowCandidates.find(
					(el) => el.getBoundingClientRect().top >= headingBottom - 2
				);
				if (firstBelow) {
					titleToContentGap = Math.round(firstBelow.getBoundingClientRect().top - headingBottom);
				}
			}
			const emptyStateBodyText = !shell
				? Array.from(root.querySelectorAll('p, .hx-notice, .empty, [role="status"], [role="alert"], [data-empty], dd, li'))
						.filter((el) => {
							if (!vis(el)) return false;
							if (
								el.closest(
									'header, nav, .ex-crumb, .ex-tabs, [role="tablist"], [data-part="PageHeading"], .ny-head, button, a'
								)
							)
								return false;
							return txt(el).length > 0;
						})
						.map(txt)
						.join(' ')
				: '';
			const rootRectVal = rectOf(root);
			const visibleLeafTops = Array.from(
				root.querySelectorAll('h1,h2,h3,a,button,p,span,header,nav,article,section,ul,ol')
			)
				.filter((el) => vis(el) && (txt(el).length > 0 || el.querySelector('svg,img')))
				.map((el) => el.getBoundingClientRect());
			const minTop = visibleLeafTops.length ? Math.min(...visibleLeafTops.map((r) => r.top)) : null;
			const firstVisibleTopGap = minTop !== null ? Math.round(minTop - rootRectVal.top) : null;
			let maxPreH1Gap = 0;
			if (firstH1El) {
				const h1Top = firstH1El.getBoundingClientRect().top;
				const preEls = Array.from(root.querySelectorAll('a,button,p,div,header,nav,span'))
					.filter((el) => {
						if (!vis(el) || el.contains(firstH1El) || firstH1El.contains(el)) return false;
						const r = el.getBoundingClientRect();
						return r.bottom <= h1Top + 2 && txt(el).length > 0;
					})
					.filter((el, _i, arr) => !arr.some((other) => other !== el && other.contains(el)))
					.map((el) => el.getBoundingClientRect())
					.sort((a, b) => a.top - b.top);
				for (let i = 1; i < preEls.length; i += 1) {
					maxPreH1Gap = Math.max(maxPreH1Gap, Math.round(preEls[i].top - preEls[i - 1].bottom));
				}
				if (preEls.length) {
					maxPreH1Gap = Math.max(maxPreH1Gap, Math.round(h1Top - preEls[preEls.length - 1].bottom));
				}
			}
			const isPaintedNotSrOnly = (el: Element) => {
				const cs = getComputedStyle(el);
				if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0) return false;
				const clipped = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
				if (cs.position === 'absolute' && el.clientWidth <= 1 && el.clientHeight <= 1 && clipped) return false;
				return true;
			};
			const paintedGlyphRects = (el: Element): DOMRect[] => {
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
			const overlappingTexts: Array<{ a: string; b: string }> = [];
			const paintedTextEntries: Array<{ el: Element; text: string; rects: DOMRect[] }> = [];
			for (const el of Array.from(
				root.querySelectorAll('h1,h2,h3,h4,p,span,a,button,strong,small,label,time,li,dt,dd,td,th,code,em')
			)) {
				if (!isPaintedNotSrOnly(el)) continue;
				const t = txt(el);
				if (!t) continue;
				const rects = paintedGlyphRects(el);
				if (!rects.length) continue;
				paintedTextEntries.push({ el, text: t, rects });
			}
			for (let i = 0; i < paintedTextEntries.length && overlappingTexts.length < 3; i += 1) {
				const a = paintedTextEntries[i];
				for (let j = i + 1; j < paintedTextEntries.length && overlappingTexts.length < 3; j += 1) {
					const b = paintedTextEntries[j];
					if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
					let hit = false;
					for (const ar of a.rects) {
						for (const br of b.rects) {
							const ow = Math.min(ar.right, br.right) - Math.max(ar.left, br.left);
							const oh = Math.min(ar.bottom, br.bottom) - Math.max(ar.top, br.top);
							if (ow > 2 && oh > 2) {
								hit = true;
								break;
							}
						}
						if (hit) break;
					}
					if (hit) overlappingTexts.push({ a: a.text, b: b.text });
				}
			}
			const rootCs = getComputedStyle(root);
			const paddingTop = Math.round(parseFloat(rootCs.paddingTop) || 0);
			const marginTop = Math.round(parseFloat(rootCs.marginTop) || 0);
			const verticallyCentered =
				(rootCs.display.includes('flex') &&
					rootCs.flexDirection.startsWith('column') &&
					rootCs.justifyContent === 'center') ||
				(rootCs.display.includes('grid') && rootCs.alignContent === 'center');
			const parseRgba = (raw: string): [number, number, number, number] | null => {
				const m = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/.exec(raw);
				if (!m) return null;
				return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
			};
			const blend = (top: [number, number, number, number], bot: [number, number, number]): [number, number, number] => {
				const a = top[3];
				return [
					Math.round(top[0] * a + bot[0] * (1 - a)),
					Math.round(top[1] * a + bot[1] * (1 - a)),
					Math.round(top[2] * a + bot[2] * (1 - a))
				];
			};
			const effectiveBg = (el: Element): [number, number, number] => {
				const layers: Array<[number, number, number, number]> = [];
				for (let cur: Element | null = el; cur; cur = cur.parentElement) {
					const c = parseRgba(getComputedStyle(cur).backgroundColor);
					if (c && c[3] > 0) {
						layers.push(c);
						if (c[3] >= 0.999) break;
					}
				}
				let rgb: [number, number, number] = [255, 255, 255];
				for (let i = layers.length - 1; i >= 0; i -= 1) rgb = blend(layers[i], rgb);
				return rgb;
			};
			const lum = ([r, g, b]: [number, number, number]) => {
				const f = (v: number) => {
					const s = v / 255;
					return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
				};
				return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
			};
			const lowContrastControls: Array<{ tag: string; text: string; ratio: number; fg: string; bg: string }> = [];
			for (const el of Array.from(
				root.querySelectorAll('button, a.ny-review, a.pbtn, .hx-pill, .pill, .badge, .chip, .tag')
			).filter(vis)) {
				if ((el as HTMLButtonElement).disabled) continue;
				const t = txt(el);
				if (!t) continue;
				const cs = getComputedStyle(el);
				if (parseFloat(cs.opacity) < 0.85) continue;
				const fgRaw = parseRgba(cs.color);
				if (!fgRaw) continue;
				const bgRgb = effectiveBg(el);
				const fgRgb = blend(fgRaw, bgRgb);
				const l1 = lum(fgRgb);
				const l2 = lum(bgRgb);
				const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
				if (ratio < 4.5) {
					lowContrastControls.push({
						tag: el.tagName.toLowerCase(),
						text: t,
						ratio: Math.round(ratio * 100) / 100,
						fg: `rgb(${fgRgb.join(',')})`,
						bg: `rgb(${bgRgb.join(',')})`
					});
					if (lowContrastControls.length >= 4) break;
				}
			}
			const narrowWrappedTexts: Array<{ el: string; text: string; width: number; lines: number; fontSize: number }> = [];
			for (const el of Array.from(
				root.querySelectorAll('p, span, dd, dt, td, strong, em, code, small, time, a, div, li')
			)) {
				if (el.children.length > 0 || !isPaintedNotSrOnly(el)) continue;
				const t = txt(el);
				if (t.length < 4) continue;
				const rects = paintedGlyphRects(el);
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
					if (!lineTops.some((top) => Math.abs(top - gr.top) < fontSize * 0.5)) {
						lineTops.push(gr.top);
					}
				}
				const lines = Math.max(1, lineTops.length);
				const effectiveWidth = r.width > 2 ? Math.min(r.width, Math.max(maxLineW, maxRight - minLeft)) : maxLineW;
				const longestWord = t.split(/\s+/).reduce((m, w) => Math.max(m, w.length), 0);
				const zeroWidthBox = r.width <= 2 && lines >= 2;
				const tooNarrowForFourChars = effectiveWidth < fontSize * 2.4 && lines >= 2;
				const wordBrokenOverThreeLines =
					lines >= 3 && longestWord >= 6 && effectiveWidth < Math.min(longestWord, 8) * fontSize * 0.55;
				if (zeroWidthBox || tooNarrowForFourChars || wordBrokenOverThreeLines) {
					const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
					narrowWrappedTexts.push({
						el: `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`,
						text: t,
						width: Math.round(r.width <= 2 ? r.width : effectiveWidth),
						lines,
						fontSize: Math.round(fontSize)
					});
					if (narrowWrappedTexts.length >= 4) break;
				}
				// Also check if painted Range glyphs are clipped by an overflow:hidden/clip container.
				if (
					(cs.overflowX === 'hidden' || cs.overflowX === 'clip') &&
					maxRight > r.right + 2 &&
					clippedTexts.length < 4
				) {
					clippedTexts.push({
						text: t,
						scrollW: Math.round(maxRight - minLeft),
						clientW: Math.round(r.width)
					});
				}
			}
			let headingRowLeft: number | null = null;
			if (firstH1El) {
				const h1R = firstH1El.getBoundingClientRect();
				let anc: Element | null = firstH1El.parentElement;
				for (let depth = 0; depth < 3 && anc && anc !== root && root.contains(anc); depth++) {
					const acs = getComputedStyle(anc);
					const horiz =
						(acs.display.includes('flex') && !acs.flexDirection.startsWith('column')) ||
						acs.display.includes('grid');
					if (horiz) {
						const glyphs = Array.from(
							anc.querySelectorAll('svg, img, .ny-glyph, .ny-avatar, [class*="glyph"], [class*="avatar"], [class*="mark"]')
						).filter((g) => vis(g) && !firstH1El.contains(g));
						for (const g of glyphs) {
							const gr = g.getBoundingClientRect();
							if (
								gr.left < h1R.left - 4 &&
								gr.right <= h1R.left + 20 &&
								gr.bottom > h1R.top - 16 &&
								gr.top < h1R.bottom + 16
							) {
								headingRowLeft = Math.min(headingRowLeft ?? gr.left, gr.left);
							}
						}
						if (headingRowLeft !== null) break;
					}
					anc = anc.parentElement;
				}
			}
			const invalidHrefs: Array<{ text: string; href: string }> = [];
			for (const el of Array.from(root.querySelectorAll('a[href]')).filter(vis)) {
				const rawHref = (el.getAttribute('href') ?? '').trim();
				if (!rawHref) continue;
				if (
					/(?:^|\/):[A-Za-z_][\w-]*(?:\/|$|[?#])/.test(rawHref) ||
					/(?:^|\/)(?:undefined|null)(?:\/|$|[?#])/i.test(rawHref)
				) {
					invalidHrefs.push({ text: txt(el), href: rawHref });
					if (invalidHrefs.length >= 4) break;
				}
			}
			const bodyFontFamily = getComputedStyle(root).fontFamily || getComputedStyle(document.body).fontFamily || '';
			const usedHxTokens = new Set<string>();
			for (const styleEl of Array.from(document.querySelectorAll('style'))) {
				if (styleEl.hasAttribute('data-hub-theme')) continue;
				const cssText = styleEl.textContent ?? '';
				for (const m of cssText.matchAll(/var\(\s*(--hx-[a-z0-9-]+)\b/gi)) {
					usedHxTokens.add(m[1]);
				}
			}
			const rootStyleForTokens = getComputedStyle(root);
			const docStyleForTokens = getComputedStyle(document.documentElement);
			const unresolvedHxTokens = [...usedHxTokens].filter(
				(tok) =>
					!rootStyleForTokens.getPropertyValue(tok).trim() &&
					!docStyleForTokens.getPropertyValue(tok).trim()
			);
			const brokenImages: Array<{ selector: string; src: string; alt: string; reason: string }> = [];
			const describeImgSelector = (el: Element): string => {
				const tag = el.tagName.toLowerCase();
				const id = el.id ? `#${el.id}` : '';
				const cls =
					typeof (el as HTMLElement).className === 'string'
						? (el as HTMLElement).className
								.trim()
								.split(/\s+/)
								.filter(Boolean)
								.slice(0, 2)
								.join('.')
						: '';
				const self = `${tag}${id}${cls ? '.' + cls : ''}`;
				const parent = el.parentElement;
				if (!parent) return self;
				const pCls =
					typeof (parent as HTMLElement).className === 'string'
						? (parent as HTMLElement).className
								.trim()
								.split(/\s+/)
								.filter(Boolean)[0]
						: '';
				return pCls ? `${parent.tagName.toLowerCase()}.${pCls} > ${self}` : self;
			};
			for (const el of Array.from(root.querySelectorAll('img, hx-img'))) {
				const cs = getComputedStyle(el);
				if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0) continue;
				const rawSrc = (el.getAttribute('src') ?? '').trim();
				const alt = (el.getAttribute('alt') ?? '').slice(0, 40);
				if (el.tagName.toLowerCase() === 'hx-img') {
					brokenImages.push({
						selector: describeImgSelector(el),
						src: rawSrc.slice(0, 120),
						alt,
						reason: 'uncompiled <hx-img> element (not a loaded <img>)'
					});
					if (brokenImages.length >= 4) break;
					continue;
				}
				const img = el as HTMLImageElement;
				const missingSrc = !rawSrc;
				const notComplete = !img.complete;
				const zeroNaturalWidth = img.naturalWidth === 0;
				if (missingSrc || notComplete || zeroNaturalWidth) {
					brokenImages.push({
						selector: describeImgSelector(img),
						src: rawSrc.slice(0, 120),
						alt,
						reason: missingSrc ? 'missing src' : notComplete ? 'not complete' : 'naturalWidth=0'
					});
					if (brokenImages.length >= 4) break;
				}
			}
			const roundedBoxOverflows: Array<{ el: string; text: string; textW: number; boxW: number }> = [];
			for (const el of Array.from(root.querySelectorAll('span,div,a,button,p,strong,small')).filter(vis)) {
				const br = el.getBoundingClientRect();
				if (br.width <= 0 || br.height <= 0 || br.width > 260) continue;
				const cs = getComputedStyle(el);
				const isSrOnly =
					br.width <= 2 &&
					br.height <= 2 &&
					cs.position === 'absolute' &&
					cs.overflow === 'hidden';
				if (isSrOnly) continue;
				const rawRadius = cs.borderTopLeftRadius || '';
				const radiusPx = parseFloat(rawRadius) || 0;
				const isCircleOrPill =
					radiusPx > 0 &&
					(rawRadius.includes('%')
						? radiusPx >= 49
						: radiusPx >= 999 || (br.width <= 80 && br.height <= 80 && radiusPx >= Math.min(br.width, br.height) / 2 - 1));
				if (!isCircleOrPill) continue;
				const rects = paintedGlyphRects(el);
				if (!rects.length) continue;
				const minL = Math.min(...rects.map((r) => r.left));
				const maxR = Math.max(...rects.map((r) => r.right));
				const minT = Math.min(...rects.map((r) => r.top));
				const maxB = Math.max(...rects.map((r) => r.bottom));
				if (minL < br.left - 1 || maxR > br.right + 1 || minT < br.top - 1 || maxB > br.bottom + 1) {
					const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
					roundedBoxOverflows.push({
						el: `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`,
						text: txt(el).slice(0, 24),
						textW: Math.round(maxR - minL),
						boxW: Math.round(br.width)
					});
					if (roundedBoxOverflows.length >= 4) break;
				}
			}
			const asymmetricMargins: Array<{ el: string; leftMargin: number; rightMargin: number }> = [];
			if (!shell && window.innerWidth <= 800) {
				// Measure inside the page root's own content area (automatically excludes any outer shell/frame sidebar gutter)
				const rr = root.getBoundingClientRect();
				const rcs = getComputedStyle(root);
				const contentLeft =
					rr.left + (parseFloat(rcs.paddingLeft) || 0) + (parseFloat(rcs.borderLeftWidth) || 0);
				const contentRight =
					rr.right - (parseFloat(rcs.paddingRight) || 0) - (parseFloat(rcs.borderRightWidth) || 0);
				const contentWidth = Math.max(1, contentRight - contentLeft);
				const blocks = Array.from(
					root.querySelectorAll('article,.hx-card,.ny-tile,[data-card],section,dl,ul,ol,form,.card')
				)
					.filter((el) => vis(el) && !el.closest('nav,header'))
					.map((el) => ({ el, r: el.getBoundingClientRect() }))
					.filter(({ r }) => r.width >= contentWidth * 0.5 && r.height > 12);
				if (blocks.length) {
					const maxW = Math.max(...blocks.map((b) => b.r.width));
					for (const { el, r } of blocks) {
						if (r.width < maxW - 24) continue;
						const leftMargin = Math.round(r.left - contentLeft);
						const rightMargin = Math.round(contentRight - r.right);
						if (Math.abs(leftMargin - rightMargin) > 4) {
							const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
							asymmetricMargins.push({
								el: `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`,
								leftMargin,
								rightMargin
							});
							if (asymmetricMargins.length >= 4) break;
						}
					}
				}
			}
			const gluedTexts: Array<{ el: string; text: string }> = [];
			const commaGluedTexts: Array<{ el: string; text: string }> = [];
			const leakedLiterals: Array<{ el: string; token: string; text: string }> = [];
			const LEAKED_LIT_RE = /(?:\[object Object\]|\b(?:true|false|undefined|null)\b)/;
			for (const el of Array.from(root.querySelectorAll('*'))) {
				if (leakedLiterals.length >= 4) break;
				if (!vis(el) || el.closest('code, pre, script, style')) continue;
				for (const child of Array.from(el.childNodes)) {
					if (child.nodeType !== Node.TEXT_NODE) continue;
					const txt = (child.textContent || '').trim();
					if (!txt) continue;
					const m = LEAKED_LIT_RE.exec(txt);
					if (m) {
						const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
						const fullText = (el.textContent || '').replace(/\s+/g, ' ').trim();
						leakedLiterals.push({ el: `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`, token: m[0], text: fullText.slice(0, 160) });
						break;
					}
				}
			}
			const GLUED_NUM_WORD_RE = /\b\d+(?!(?:px|rem|dvh|min|mins|sec|secs|hrs|days|wks|mos|yrs|st|nd|rd|th|am|pm)\b)[a-z]{3,}\b/g;
			const GLUED_DOT_RE = /[A-Za-z0-9]+[·•]|[·•][A-Za-z0-9]+/g;
			const GLUED_COMMA_RE = /[A-Za-z0-9]+,[A-Za-z][A-Za-z0-9]*/g;
			const HEX_COMMIT_RE = /^[a-f0-9]{7,40}$/i;
			const seenGlued = new Set<string>();
			const seenCommaGlued = new Set<string>();
			const pushGlued = (el: Element, sample: string) => {
				if (gluedTexts.length >= 4 || seenGlued.has(sample)) return;
				seenGlued.add(sample);
				const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
				gluedTexts.push({ el: `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`, text: sample.slice(0, 48) });
			};
			const pushCommaGlued = (el: Element, sample: string) => {
				if (commaGluedTexts.length >= 4 || seenCommaGlued.has(sample)) return;
				seenCommaGlued.add(sample);
				const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
				commaGluedTexts.push({ el: `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`, text: sample.slice(0, 48) });
			};
			const nodeEdgeRect = (node: Node): DOMRect | null => {
				if (node.nodeType === Node.TEXT_NODE) {
					const r = document.createRange();
					r.selectNodeContents(node);
					const rects = Array.from(r.getClientRects()).filter((x) => x.width > 0 && x.height > 0);
					return rects.length ? rects[rects.length - 1] : null;
				}
				if (node.nodeType === Node.ELEMENT_NODE && vis(node as Element)) {
					return (node as Element).getBoundingClientRect();
				}
				return null;
			};
			const nodeStartRect = (node: Node): DOMRect | null => {
				if (node.nodeType === Node.TEXT_NODE) {
					const r = document.createRange();
					r.selectNodeContents(node);
					const rects = Array.from(r.getClientRects()).filter((x) => x.width > 0 && x.height > 0);
					return rects.length ? rects[0] : null;
				}
				if (node.nodeType === Node.ELEMENT_NODE && vis(node as Element)) {
					return (node as Element).getBoundingClientRect();
				}
				return null;
			};
			for (const el of Array.from(root.querySelectorAll('p,span,div,li,a,button,h1,h2,h3,h4,dd,dt,small,strong')).filter(vis)) {
				if (gluedTexts.length >= 4 && commaGluedTexts.length >= 4) break;
				if (el.closest('code, pre')) continue;
				// Check single text nodes for number directly followed by word (e.g. "3linked"), separator ·/• missing space, or comma directly followed by a letter (e.g. "Mac,Studio")
				for (const node of Array.from(el.childNodes)) {
					if (node.nodeType === Node.TEXT_NODE) {
						const raw = node.textContent ?? '';
						for (const m of raw.matchAll(GLUED_NUM_WORD_RE)) {
							if (HEX_COMMIT_RE.test(m[0])) continue;
							pushGlued(el, m[0]);
						}
						for (const m of raw.matchAll(GLUED_DOT_RE)) {
							pushGlued(el, m[0]);
						}
						for (const m of raw.matchAll(GLUED_COMMA_RE)) {
							pushCommaGlued(el, m[0]);
						}
					}
				}
				// Check adjacent inline children glued with zero whitespace and <2px visual gap (e.g. "Studio Mac" + "linked", "3" + "linked", "Active" + "· Primary", "Mac," + "Studio")
				const children = Array.from(el.childNodes).filter((n) => {
					if (n.nodeType === Node.TEXT_NODE) return (n.textContent ?? '').length > 0;
					if (n.nodeType === Node.ELEMENT_NODE) return vis(n as Element) && txt(n as Element).length > 0;
					return false;
				});
				for (let i = 0; i + 1 < children.length && (gluedTexts.length < 4 || commaGluedTexts.length < 4); i += 1) {
					const a = children[i];
					const b = children[i + 1];
					const aText = a.textContent ?? '';
					const bText = b.textContent ?? '';
					if (!aText || !bText) continue;
					if (/\s$/.test(aText) || /^\s/.test(bText)) continue;
					const gluedWord = /[A-Za-z0-9]$/.test(aText) && /^[A-Za-z]/.test(bText);
					const gluedDot =
						(/[A-Za-z0-9]$/.test(aText) && /^[·•]/.test(bText)) ||
						(/[·•]$/.test(aText) && /^[A-Za-z0-9]/.test(bText));
					const gluedComma = /,$/.test(aText) && /^[A-Za-z]/.test(bText);
					if (!gluedWord && !gluedDot && !gluedComma) continue;
					const ar = nodeEdgeRect(a);
					const br = nodeStartRect(b);
					if (!ar || !br) continue;
					const verticalOverlap = Math.min(ar.bottom, br.bottom) - Math.max(ar.top, br.top);
					const sameLine =
						verticalOverlap > 0 &&
						Math.abs(ar.top - br.top) < Math.max(ar.height, br.height) * 0.7;
					const visualGap = br.left - ar.right;
					if (sameLine && visualGap >= -4 && visualGap < 2) {
						const sample = `${aText.trim().slice(-16)}${bText.trim().slice(0, 16)}`;
						if (gluedComma) pushCommaGlued(el, sample);
						else pushGlued(el, sample);
					}
				}
			}
			const BUSY_TEXT_RE = /\b(?:sending|saving|loading|submitting)\s*(?:\.\.\.|…)/i;
			const SUCCESS_TEXT_RE = /\b(?:answer sent|feedback sent|message sent|saved|submitted)\b/i;
			const busyIndicators: Array<{ el: string; text: string }> = [];
			let hasSuccessNotice = false;
			for (const el of Array.from(root.querySelectorAll('button,[role="button"],[aria-busy="true"],p,div,span')).filter(vis)) {
				const t = txt(el);
				const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
				const tag = `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`;
				const isAriaBusy = el.getAttribute('aria-busy') === 'true';
				const isButton = el.matches('button,[role="button"]');
				if (isAriaBusy || (isButton && BUSY_TEXT_RE.test(t))) {
					if (busyIndicators.length < 4) busyIndicators.push({ el: tag, text: (t || 'aria-busy=true').slice(0, 40) });
				} else if (!isButton && el.children.length === 0 && BUSY_TEXT_RE.test(t)) {
					if (busyIndicators.length < 4) busyIndicators.push({ el: tag, text: t.slice(0, 40) });
				}
				if (!isButton && el.children.length <= 1 && SUCCESS_TEXT_RE.test(t)) {
					hasSuccessNotice = true;
				}
			}
			const tightFormSiblingGaps: Array<{ prev: string; next: string; gap: number }> = [];
			const describeBlock = (el: Element) => {
				const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
				return `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`;
			};
			const isFormNoticeOrAction = (el: Element): boolean => {
				if (el.matches('[role="alert"],[role="status"],.ask-confirm,.ny-actions,.error-note,.sent-note,.sent-link,.notice,.banner,.confirm,.actions')) {
					return true;
				}
				if (el.matches('button,form,[data-part]')) return true;
				if (el.querySelector('button,[role="button"],[role="alert"],[role="status"]')) return true;
				const cs = getComputedStyle(el);
				const hasBg = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent';
				const hasBorder = parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderBottomWidth) > 0;
				return hasBg && hasBorder;
			};
			const isNoticeOrStatusBlock = (el: Element): boolean => {
				if (el.matches('[role="alert"],[role="status"],.ask-confirm,.error-note,.sent-note,.notice,.banner,.confirm')) {
					return true;
				}
				const cs = getComputedStyle(el);
				const hasBg = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent';
				const hasBorder = parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderBottomWidth) > 0;
				if (hasBg && hasBorder && !el.matches('article,li,ul,ol')) return true;
				return el.matches('p,div') && SUCCESS_TEXT_RE.test(txt(el));
			};
			for (const container of Array.from(root.querySelectorAll('form,section.ny-card,section[data-field],article,[data-part] > section,[data-part] > form')).filter(vis)) {
				if (tightFormSiblingGaps.length >= 4) break;
				const kids = Array.from(container.children).filter((c) => {
					if (!vis(c)) return false;
					const r = c.getBoundingClientRect();
					return r.width >= 40 && r.height >= 12;
				});
				for (let i = 0; i + 1 < kids.length && tightFormSiblingGaps.length < 4; i += 1) {
					const prev = kids[i];
					const next = kids[i + 1];
					const prevActive = isFormNoticeOrAction(prev);
					const nextActive = isFormNoticeOrAction(next);
					if (!(prevActive && nextActive)) continue;
					if (!isNoticeOrStatusBlock(prev) && !isNoticeOrStatusBlock(next)) continue;
					const pr = prev.getBoundingClientRect();
					const nr = next.getBoundingClientRect();
					if (nr.top < pr.bottom - 2) continue;
					const gap = Math.round(nr.top - pr.bottom);
					if (gap < 12) {
						tightFormSiblingGaps.push({ prev: describeBlock(prev), next: describeBlock(next), gap });
					}
				}
			}
			const emptyTableColumns: Array<{ header: string; rows: number }> = [];
			const emptyTableCells: Array<{ header: string; row: number }> = [];
			for (const table of Array.from(root.querySelectorAll('table')).filter(vis)) {
				const headers = Array.from(table.querySelectorAll('thead th, tr:first-child th')).map((th, idx) => txt(th) || `col-${idx + 1}`);
				const bodyRows = Array.from(table.querySelectorAll('tbody tr')).filter(vis);
				if (!bodyRows.length) continue;
				const colEmptyCounts = new Map<number, number>();
				const colTotalCounts = new Map<number, number>();
				bodyRows.forEach((tr, rowIdx) => {
					const cells = Array.from(tr.querySelectorAll('td')).filter((td) => getComputedStyle(td).display !== 'none');
					cells.forEach((td, colIdx) => {
						colTotalCounts.set(colIdx, (colTotalCounts.get(colIdx) ?? 0) + 1);
						const cellText = txt(td);
						const hasMediaOrControl = Boolean(td.querySelector('img, svg, button, input, a'));
						if (!cellText && !hasMediaOrControl) {
							colEmptyCounts.set(colIdx, (colEmptyCounts.get(colIdx) ?? 0) + 1);
							if (emptyTableCells.length < 6) {
								emptyTableCells.push({ header: headers[colIdx] ?? `col-${colIdx + 1}`, row: rowIdx + 1 });
							}
						}
					});
				});
				for (const [colIdx, total] of colTotalCounts) {
					if (total > 0 && (colEmptyCounts.get(colIdx) ?? 0) === total && emptyTableColumns.length < 4) {
						emptyTableColumns.push({ header: headers[colIdx] ?? `col-${colIdx + 1}`, rows: total });
					}
				}
			}
			const DUP_STATUS_RE = /\b(active|idle|blocked|open|closed|pending|passed|failed|queued|sent|running|done|ready|sample|offline|online)\s+\1\b/i;
			const SINGLE_STATUS_RE = /^(active|idle|blocked|open|closed|pending|passed|failed|queued|sent|running|done|ready|sample|offline|online)$/i;
			const duplicateStatusWords: Array<{ el: string; text: string }> = [];
			for (const el of Array.from(root.querySelectorAll('span,p,td,dd,div,h1,h2,h3,li,button,a')).filter(vis)) {
				if (duplicateStatusWords.length >= 4) break;
				if (el.children.length > 2) continue;
				const t = txt(el);
				const m = DUP_STATUS_RE.exec(t);
				if (m) {
					const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
					duplicateStatusWords.push({ el: `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`, text: m[0] });
				}
			}
			// Also catch the same status word rendered twice as separate leaf elements inside one card (e.g. badge "Passed" + text "Passed")
			for (const card of Array.from(root.querySelectorAll('article, .card, .ny-card, .tile, section.ny-card, .grid > div, dl')).filter(vis)) {
				if (duplicateStatusWords.length >= 4) break;
				if (card.querySelector('article, tr')) continue;
				const counts = new Map<string, { raw: string; n: number }>();
				for (const leaf of Array.from(card.querySelectorAll('span,p,dd,div,strong,small')).filter(vis)) {
					if (leaf.children.length > 0 || leaf.closest('button, a')) continue;
					const t = txt(leaf);
					if (!SINGLE_STATUS_RE.test(t)) continue;
					const key = t.toLowerCase();
					const cur = counts.get(key);
					counts.set(key, { raw: cur?.raw ?? t, n: (cur?.n ?? 0) + 1 });
				}
				for (const entry of counts.values()) {
					if (entry.n >= 2 && duplicateStatusWords.length < 4) {
						const cls = typeof (card as HTMLElement).className === 'string' ? (card as HTMLElement).className.trim().split(/\s+/)[0] : '';
						duplicateStatusWords.push({
							el: `<${card.tagName.toLowerCase()}${cls ? '.' + cls : ''}>`,
							text: `${entry.raw} (x${entry.n} in card)`
						});
					}
				}
			}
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
				sectionTexts,
				visibleNavItems,
				visibleButtons,
				activeNavItems,
				h1Rect: firstH1El ? rectOf(firstH1El) : null,
				headingRowLeft,
				firstContentRect: firstContentCardEl ? rectOf(firstContentCardEl) : null,
				titleToContentGap,
				h1OverlapElement,
				emptyStateBodyText,
				firstVisibleTopGap,
				maxPreH1Gap,
				overlappingTexts,
				rootBoxStyle: { paddingTop, marginTop, verticallyCentered },
				lowContrastControls,
				narrowWrappedTexts,
				invalidHrefs,
				bodyFontFamily,
				unresolvedHxTokens,
				brokenImages,
				roundedBoxOverflows,
				asymmetricMargins,
				gluedTexts,
				leakedLiterals,
				commaGluedTexts,
				busyIndicators,
				hasSuccessNotice,
				tightFormSiblingGaps,
				emptyTableColumns,
				emptyTableCells,
				duplicateStatusWords
			};
		},
		{ partName: part, shell: isShell }
	);
}

/** Verify a shared component fills its parent (left & width within 2px, no overflow) across block, flex-center, and grid-center parents. */
export async function verifySharedComponentParents(page: Page, part: string): Promise<string[]> {
	return page.evaluate((partName) => {
		const el = document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null;
		if (!el || !el.parentNode) return [];
		const parent = el.parentNode;
		const nextSibling = el.nextSibling;
		const wrapper = document.createElement('div');
		parent.insertBefore(wrapper, el);
		wrapper.appendChild(el);
		const modes: Array<[string, string]> = [
			['block', 'display:block;width:100%;box-sizing:border-box;margin:0;padding:0'],
			['flex-center', 'display:flex;flex-direction:column;align-items:center;width:100%;box-sizing:border-box;margin:0;padding:0'],
			['grid-center', 'display:grid;justify-items:center;width:100%;box-sizing:border-box;margin:0;padding:0']
		];
		const issues: string[] = [];
		try {
			for (const [name, style] of modes) {
				wrapper.setAttribute('style', style);
				const pr = wrapper.getBoundingClientRect();
				const cr = el.getBoundingClientRect();
				if (Math.abs(cr.left - pr.left) > 2 || Math.abs(cr.width - pr.width) > 2) {
					issues.push(
						`Shared component "${partName}" fails ${name} parent fill (child left=${Math.round(cr.left)}px width=${Math.round(cr.width)}px vs parent left=${Math.round(pr.left)}px width=${Math.round(pr.width)}px; set width:100% with no auto margin or max-width)`
					);
				} else if (el.scrollWidth > pr.width + 2) {
					issues.push(
						`Shared component "${partName}" overflows ${name} parent (${Math.round(el.scrollWidth)}px > ${Math.round(pr.width)}px)`
					);
				}
			}
		} finally {
			parent.insertBefore(el, nextSibling);
			wrapper.remove();
		}
		return issues;
	}, part);
}
