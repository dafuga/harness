import type { EyeReviewExpectation, RenderedDomSnapshot } from './factoryRunUiEyeChecks.types';

const ISO_DATE_RE = /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?\b/;
export const normEyeText = (s: string): string => s.replace(/\s+/g, ' ').trim();
export const normEyeLow = (s: string): string => normEyeText(s).toLowerCase();

function collectFixtureStringValues(value: unknown, out: Set<string>, depth = 0): void {
	if (depth > 8 || value === null || value === undefined) return;
	if (typeof value === 'string') {
		const trimmed = normEyeText(value);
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

function extractNavItems(clean: string): string[] {
	const navItems = new Set<string>();
	const navRe = /<nav\b[^>]*>([\s\S]*?)<\/nav>/gi;
	for (let nm = navRe.exec(clean); nm; nm = navRe.exec(clean)) {
		const itemRe = /<(?:a|button)\b[^>]*>([\s\S]*?)<\/(?:a|button)>/gi;
		for (let im = itemRe.exec(nm[1]); im; im = itemRe.exec(nm[1])) {
			const text = normEyeText(im[1].replace(/<[^>]+>/g, ' '));
			if (text && text.length <= 60 && !/^\d+$/.test(text)) navItems.add(text);
		}
	}
	return [...navItems];
}

/** Extract expected visible section headings, nav items, and buttons from an approved design HTML string. */
export function extractDesignSections(
	designHtml: string,
	omitted: readonly string[] = []
): EyeReviewExpectation {
	const clean = designHtml.replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi, ' ');
	const navItems = extractNavItems(clean);
	const sections = new Set<string>();
	const buttons = new Set<string>();
	const withoutNav = clean.replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, ' ');
	const tagRe = /<(h2|h3|button)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
	for (let m = tagRe.exec(withoutNav); m; m = tagRe.exec(withoutNav)) {
		const tag = m[1].toLowerCase();
		const attrs = m[2] ?? '';
		const text = normEyeText(m[3].replace(/<[^>]+>/g, ' '));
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
		...(navItems.length ? { expectedNavItems: navItems } : {}),
		...(buttons.size ? { expectedButtons: [...buttons] } : {}),
		omitted
	};
}

function auditTextOverflowIssues(snap: RenderedDomSnapshot, vp: string): string[] {
	const issues: string[] = [];
	const isoMatch = ISO_DATE_RE.exec(snap.rootText);
	if (isoMatch) issues.push(`Raw ISO date rendered in visible text (${isoMatch[0]})`);
	if (snap.clippedTexts.length) {
		const sample = snap.clippedTexts[0];
		issues.push(`Cut-off text clipped horizontally ("${sample.text.slice(0, 40)}", ${sample.scrollW}px > ${sample.clientW}px)`);
	}
	if (snap.narrowWrappedTexts?.length) {
		const w = snap.narrowWrappedTexts[0];
		issues.push(
			`Text wrapped in too-narrow box on ${w.el} ("${w.text.slice(0, 30)}", width=${w.width}px, ~${w.lines} lines at ${w.fontSize}px font) at ${vp}; use one label/value pair per row or minmax(0, 1fr) value column`
		);
	}
	if (snap.overlappingTexts?.length) {
		const sample = snap.overlappingTexts[0];
		issues.push(
			`Overlapping text at ${vp}: "${sample.a.slice(0, 30)}" overlaps "${sample.b.slice(0, 30)}" (fix layout/grid/dd margin:0 and card min-height so painted text never overlaps)`
		);
	}
	if (snap.roundedBoxOverflows?.length) {
		const b = snap.roundedBoxOverflows[0];
		issues.push(
			`Text overflows rounded/circle box ${b.el} at ${vp} ("${b.text.slice(0, 24)}", text=${b.textW}px > box=${b.boxW}px); keep avatar/pill text within its box`
		);
	}
	if (snap.flexColumnBlankSpaces?.length) {
		const f = snap.flexColumnBlankSpaces[0];
		issues.push(
			`Unexplained blank space inside flex-column item ${f.el} at ${vp} ("${f.text.slice(0, 32)}", box=${f.boxH}px vs content=${f.contentH}px, flex-basis=${f.flexBasis}); set flex: 0 0 auto at the column breakpoint so horizontal flex-basis does not become vertical height`
		);
	}
	return issues;
}

function auditPunctAndTableIssues(snap: RenderedDomSnapshot, vp: string): string[] {
	const issues: string[] = [];
	if (snap.spaceBeforePunctTexts?.length) {
		const p = snap.spaceBeforePunctTexts[0];
		issues.push(
			`Visible space before punctuation on ${p.el} at ${vp} ("${p.text.slice(0, 48)}"); attach ":", ",", ".", "%" directly to the preceding text with no space or flex gap before it (e.g. "Claude: 71% left")`
		);
	}
	if (snap.leadingSeparatorLines?.length) {
		const s = snap.leadingSeparatorLines[0];
		issues.push(
			`Wrapped line starts with a separator on ${s.el} at ${vp} ("${s.text.slice(0, 48)}"); keep separators attached to the preceding item or render metadata items with CSS gap instead of a leading "·", "|", or ","`
		);
	}
	if (snap.asymmetricSepTexts?.length) {
		const a = snap.asymmetricSepTexts[0];
		issues.push(
			`Separator dash glued to text on one side on ${a.el} at ${vp} ("${a.text.slice(0, 48)}"); put a space on both sides of "—", "–", or "·" (e.g. "Page — page")`
		);
	}
	if (snap.emptyTableColumns?.length) {
		const c = snap.emptyTableColumns[0];
		issues.push(
			`Empty table column "${c.header}" (${c.rows} empty rows) at ${vp}; populate real values or omit empty columns`
		);
	} else if (snap.emptyTableCells?.length) {
		const c = snap.emptyTableCells[0];
		issues.push(
			`Empty table cell in column "${c.header}" (row ${c.row}) at ${vp}; render a real value or explicit "—"`
		);
	}
	if (snap.duplicateStatusWords?.length) {
		const d = snap.duplicateStatusWords[0];
		issues.push(
			`Duplicate status word on ${d.el} at ${vp} ("${d.text.slice(0, 40)}"); render the status label once`
		);
	}
	return issues;
}

function auditTextQualityIssues(
	snap: RenderedDomSnapshot,
	spec: EyeReviewExpectation | undefined,
	vp: string
): string[] {
	const issues: string[] = [];
	if (snap.leakedLiterals?.length) {
		const fixtureStrings = new Set<string>();
		if (spec?.fixtureProps) collectFixtureStringValues(spec.fixtureProps, fixtureStrings);
		const bad = snap.leakedLiterals.find(
			(l) => l.token === '[object Object]' || !fixtureStrings.has(normEyeText(l.text))
		);
		if (bad) {
			issues.push(
				`Leaked literal "${bad.token}" rendered in ${bad.el} at ${vp} ("${bad.text.slice(0, 48)}"); never render raw booleans, undefined, null, or [object Object] as visible text`
			);
		}
	}
	if (snap.gluedTexts?.length) {
		const g = snap.gluedTexts[0];
		issues.push(
			`Glued words or number+word without separator on ${g.el} at ${vp} ("${g.text.slice(0, 40)}"); insert an explicit space or " · " separator`
		);
	}
	if (snap.commaGluedTexts?.length) {
		const g = snap.commaGluedTexts[0];
		issues.push(
			`Missing space after comma on ${g.el} at ${vp} ("${g.text.slice(0, 40)}"); Svelte trims whitespace inside template blocks—build comma-separated lists via a single expression like {items.map(...).join(', ')} or {', '}`
		);
	}
	return [...issues, ...auditPunctAndTableIssues(snap, vp)];
}

export function auditMediaAndStyleIssues(snap: RenderedDomSnapshot, vp: string): string[] {
	const issues: string[] = [];
	if (snap.lowContrastControls?.length) {
		const c = snap.lowContrastControls[0];
		issues.push(`Low text contrast on ${c.tag} "${c.text.slice(0, 30)}" at ${vp}: ${c.ratio}:1 (${c.fg} on ${c.bg}, minimum 4.5:1)`);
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
		issues.push(`Missing Hub app stylesheet or unresolved design tokens (${snap.unresolvedHxTokens.slice(0, 4).join(', ')})`);
	}
	for (const img of snap.brokenImages ?? []) {
		const sel = img.selector || 'img';
		const srcLabel = img.src ? `src="${img.src}"` : 'src="" (missing)';
		const reason = img.reason || 'naturalWidth=0';
		issues.push(
			`Broken or unloaded image at ${vp}: ${sel} ${srcLabel} (${reason}); every visible <img> must have a valid src and be loaded (complete && naturalWidth > 0) at capture time`
		);
	}
	return issues;
}

export function auditTextAndDataIssues(
	snap: RenderedDomSnapshot,
	spec: EyeReviewExpectation | undefined,
	vp: string
): string[] {
	return [...auditTextOverflowIssues(snap, vp), ...auditTextQualityIssues(snap, spec, vp)];
}
