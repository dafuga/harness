// @harness-uid u_kw7hf3onif
import type { SectionDrawResult } from './designSectionSplit.types';

const embeddedHtmlMarkers = ['<!doctype', '<style', '<!-- harness-section:start:'];
const unattributableDefectRe = /\b(?:is\s+missing|omits)\b/i;
const forbiddenTagDefectRe =
	/\b(?:uses\s+link,\s*frame,\s*object,\s*base\s+or\s+form|has\s+a\s+script)\b/i;
const forbiddenSectionTagRe = /<(script|link|iframe|frame|object|embed|base|form)\b/gi;

const forbiddenTagHints: Record<string, string> = {
	form: 'replace <form> with <div role="search"> (for search) or <div>',
	link: 'omit <link> (put all styles in the "css" field)',
	iframe: 'omit <iframe> (draw static HTML instead)',
	frame: 'omit <frame> (draw static HTML instead)',
	object: 'omit <object> (use inline <svg> instead)',
	embed: 'omit <embed> (use inline <svg> instead)',
	base: 'omit <base>',
	script: 'omit <script> (artboards are static markup and styles)'
};

/** Returns deduplicated lowercase forbidden HTML tag names present in a section's markup. */
export function findForbiddenSectionTags(html: string): string[] {
	return [...new Set([...html.matchAll(forbiddenSectionTagRe)].map((m) => m[1].toLowerCase()))];
}

/** Explicit per-section retry feedback naming offending forbidden tags, or undefined when clean. */
export function sectionForbiddenTagFeedback(html: string): string | undefined {
	const tags = findForbiddenSectionTags(html);
	if (!tags.length) return undefined;
	const list = tags.map((t) => `<${t}>`).join(', ');
	const hints = tags.map((t) => forbiddenTagHints[t] ?? `omit <${t}>`).join('; ');
	return `Forbidden tag(s) in this section: ${list}. Fix: ${hints}.`;
}

/** Decides whether an existing section result can be kept during a targeted fix round. */
export function keptSectionFeedback(
	kept: SectionDrawResult | undefined,
	redrawIds: Set<string>,
	fallback?: string
) {
	if (!kept) return { reuse: false, feedback: fallback };
	const tagFeedback = sectionForbiddenTagFeedback(kept.html);
	if (tagFeedback) return { reuse: false, feedback: tagFeedback };
	return { reuse: !redrawIds.has(kept.id), feedback: fallback };
}

const entityMap: Record<string, string> = {
	'&nbsp;': ' ',
	'&amp;': '&',
	'&lt;': '<',
	'&gt;': '>',
	'&quot;': '"',
	'&#39;': "'"
};

function stripEmbeddedHtml(text: string): string {
	const lower = text.toLowerCase();
	const idx = embeddedHtmlMarkers
		.map((m) => lower.indexOf(m))
		.filter((n) => n >= 0)
		.sort((a, b) => a - b)[0];
	if (idx === undefined || text.slice(idx).trim().length < 400) return text;
	return text.slice(0, idx).trim();
}

function normalizeText(html: string): string {
	return html
		.replace(/<[^>]+>/g, ' ')
		.replace(/&(?:nbsp|amp|lt|gt|quot|#39);/gi, (m) => entityMap[m.toLowerCase()] ?? ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.toLowerCase();
}

function splitDefects(failure: string): string[] {
	const text = stripEmbeddedHtml(failure);
	const bullets = [...text.matchAll(/^\s*-\s+(.+)$/gm)].map((m) => m[1].trim()).filter(Boolean);
	if (bullets.length) return bullets;
	const trimmed = text.trim();
	return trimmed ? [trimmed] : [];
}

function defectTokens(defect: string): string[] {
	const doubleQuoted = [...defect.matchAll(/"([^"\n]{3,80})"/g)].map((m) => m[1]);
	const singleQuoted = [...defect.matchAll(/(?:^|[^\w])'([^'\n]{3,80})'(?=$|[^\w])/g)].map(
		(m) => m[1]
	);
	const backticked = [...defect.matchAll(/`([^`\n]{3,80})`/g)].map((m) => m[1]);
	const vars = [...defect.matchAll(/--[a-z0-9-]+/gi)].map((m) => m[0]);
	return [
		...new Set(
			[...doubleQuoted, ...singleQuoted, ...backticked, ...vars].map((t) => t.toLowerCase())
		)
	];
}

const tileGridDefectRe = /\b(?:tile\s+grid|entry\s+tiles?|cards?\s+grid|main\s+grid)\b/i;
const isGridSection = (s: { id: string; raw: string }) =>
	/\b(?:tiles?|grid|cards)\b/i.test(s.id) || /\bdisplay\s*:\s*(?:inline-)?grid\b/i.test(s.raw);

function attributeDefect(
	indexed: Array<{ id: string; html: string; raw: string; plain: string }>,
	defect: string
): string[] | undefined {
	if (forbiddenTagDefectRe.test(defect)) {
		const hits = indexed
			.filter((s) => findForbiddenSectionTags(s.html).length > 0)
			.map((s) => s.id);
		return hits.length ? hits : undefined;
	}
	if (unattributableDefectRe.test(defect)) return undefined;
	const tokens = defectTokens(defect);
	if (!tokens.length) return undefined;
	const tokenHits = indexed
		.filter((s) => tokens.some((t) => s.raw.includes(t) || s.plain.includes(t)))
		.map((s) => s.id);
	if (!tokenHits.length) return undefined;
	if (!tileGridDefectRe.test(defect)) return tokenHits;
	const gridHits = indexed.filter(isGridSection).map((s) => s.id);
	return [...new Set([...gridHits, ...tokenHits])];
}

/**
 * Matches a measured failure or self-check feedback to every affected section ID.
 * If any defect cannot be attributed to a specific section, returns all section IDs.
 */
export function matchFailingSectionIds(sections: SectionDrawResult[], failure: string): string[] {
	const allIds = sections.map((s) => s.id);
	if (!sections.length) return [];
	const defects = splitDefects(failure);
	if (!defects.length) return allIds;
	const indexed = sections.map((s) => ({
		id: s.id,
		html: s.html,
		raw: `${s.id} ${s.css} ${s.html}`.toLowerCase(),
		plain: normalizeText(s.html)
	}));
	const matched = new Set<string>();
	for (const defect of defects) {
		const hits = attributeDefect(indexed, defect);
		if (!hits) return allIds;
		for (const id of hits) matched.add(id);
	}
	return allIds.filter((id) => matched.has(id));
}

/** Filters multi-bullet fix feedback to only bullets relevant to `sectionId` so sibling sections do not duplicate controls. */
export function scopedSectionFeedback(
	sectionId: string,
	sections: SectionDrawResult[],
	failure?: string
): string | undefined {
	if (!failure || !sections.length) return failure;
	const defects = splitDefects(failure);
	if (defects.length <= 1) return failure;
	const indexed = sections.map((s) => ({
		id: s.id,
		html: s.html,
		raw: `${s.id} ${s.css} ${s.html}`.toLowerCase(),
		plain: normalizeText(s.html)
	}));
	const relevant = defects.filter((defect) => {
		const hits = attributeDefect(indexed, defect);
		return !hits || hits.includes(sectionId);
	});
	return relevant.length ? relevant.map((d) => `- ${d}`).join('\n') : failure;
}

const stripRootBlocks = (css?: string) =>
	(css ?? '').replace(/:root(?:\[[^\]]*\])?\s*\{[^}]*\}/g, '').trim();

/** Appends matching Desktop section CSS and HTML during Tablet/Phone rework or fix rounds to keep items and colours in sync. */
export function syncedDesktopFeedback(
	feedback: string | undefined,
	desktopSections: Array<{ id: string; sourceHtml?: string; sourceCss?: string }> | undefined,
	sectionId: string,
	index: number
): string | undefined {
	if (!feedback || !desktopSections?.length) return feedback;
	const desk = desktopSections.find((s) => s.id === sectionId) ?? desktopSections[index];
	const deskCss = stripRootBlocks(desk?.sourceCss);
	const extras = [
		deskCss
			? `Match the colour tokens and typography style of the current Desktop section CSS:\n${deskCss.slice(0, 1_100)}`
			: '',
		desk?.sourceHtml
			? `Match the exact item titles and order of the current Desktop section:\n${desk.sourceHtml.slice(0, 900)}`
			: ''
	].filter(Boolean);
	return extras.length ? [feedback, ...extras].join('\n') : feedback;
}
