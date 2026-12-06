// @harness-uid u_kw7hf3onif
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import type {
	DesignSectionSpec,
	ExtractedDesignDoc,
	SectionDrawResult
} from './designSectionSplit.types';

/** Prompt and section budgets keeping every design Haiku max call bounded and fast. */
export const designSplitBudgets = {
	maxSingleDrawPromptChars: 11_000,
	maxInlineSourceHtmlChars: 3_500,
	maxSectionCallPromptChars: 11_000,
	maxSectionsPerArtboard: 6,
	maxReviewImagesPerCall: 2,
	maxCompactBriefChars: 3_000,
	maxSharedCssHintChars: 1_200,
	maxSectionSourceChars: 4_200
} as const;

const styleTagRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
const markedSectionRe =
	/<!--\s*harness-section:start:([\w-]+)\s*-->([\s\S]*?)<!--\s*harness-section:end:\1\s*-->/g;
const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

function splitStyleAndMarkup(html: string): { css: string; body: string } {
	const styles: string[] = [];
	let body = html.replace(styleTagRe, (_, css: string) => {
		styles.push(css.trim());
		return '';
	});
	const bodyMatch = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(body);
	if (bodyMatch) body = bodyMatch[1];
	body = body
		.replace(/<!doctype[^>]*>/gi, '')
		.replace(/<\/?(?:html|head)\b[^>]*>/gi, '')
		.replace(/<meta\b[^>]*>/gi, '')
		.trim();
	return { css: styles.join('\n'), body };
}

function firstWrapperClass(body: string): string {
	const m = /^<(?:div|main|section)\b[^>]*\bclass=["']([^"']+)["']/i.exec(body.trim());
	return m ? m[1].trim().split(/\s+/)[0] : 'hx-page';
}

function unwrapOuterContainer(body: string): { pageClass: string; inner: string } {
	const trimmed = body.trim();
	const open = /^<(div|main)\b[^>]*>/i.exec(trimmed);
	if (!open) return { pageClass: 'hx-page', inner: trimmed };
	const tag = open[1].toLowerCase();
	const closeTag = `</${tag}>`;
	if (!trimmed.toLowerCase().endsWith(closeTag)) return { pageClass: firstWrapperClass(trimmed), inner: trimmed };
	const inner = trimmed.slice(open[0].length, trimmed.length - closeTag.length).trim();
	return { pageClass: firstWrapperClass(trimmed), inner };
}

function tagDelta(token: string, tag: string): -1 | 0 | 1 {
	if (token.startsWith('</')) return -1;
	return token.endsWith('/>') || voidTags.has(tag) ? 0 : 1;
}

/** Extracts top-level HTML elements at depth 0 using balanced open/close tag scanning. */
function topLevelBlocks(markup: string): string[] {
	const blocks: string[] = [];
	let depth = 0,
		start = -1;
	for (const match of markup.matchAll(/<\/?([a-zA-Z][\w-]*)[^>]*>/g)) {
		const delta = tagDelta(match[0], match[1].toLowerCase());
		const idx = match.index ?? 0;
		if (depth === 0 && delta >= 0) start = idx;
		depth = Math.max(0, depth + delta);
		if (depth === 0 && start >= 0 && delta <= 0) {
			blocks.push(markup.slice(start, idx + match[0].length).trim());
			start = -1;
		}
	}
	return blocks.filter(Boolean);
}

function inferKind(id: string, html: string): DesignSectionSpec['kind'] {
	const hay = `${id} ${html.slice(0, 120)}`.toLowerCase();
	if (/<header\b|header|topbar/.test(hay)) return 'header';
	if (/action|toolbar|button-row|footer/.test(hay)) return 'actions';
	if (/status|summary/.test(hay)) return 'status';
	if (/grid|list|table|rows|cards/.test(hay)) return 'list';
	if (/dialog|modal/.test(hay)) return 'dialog';
	return 'main';
}

function labelBlock(html: string, index: number): { id: string; title: string } {
	const aria = /aria-label=["']([^"']+)["']/i.exec(html)?.[1];
	const heading = /<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i.exec(html)?.[1]?.replace(/<[^>]+>/g, '').trim();
	const tag = /^<([a-zA-Z][\w-]*)/.exec(html)?.[1]?.toLowerCase() ?? 'section';
	const title = ([aria, heading].find((v) => Boolean(v?.trim())) ?? `${tag} ${index + 1}`).slice(0, 72);
	const slug = title
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.slice(0, 28);
	return { id: slug || `section-${index}`, title };
}

function packBlocks(blocks: string[]): string[] {
	if (blocks.length <= designSplitBudgets.maxSectionsPerArtboard) return blocks;
	const perGroup = Math.ceil(blocks.length / designSplitBudgets.maxSectionsPerArtboard);
	const packed: string[] = [];
	for (let i = 0; i < blocks.length; i += perGroup)
		packed.push(blocks.slice(i, i + perGroup).join('\n'));
	return packed;
}

/** Deterministically extracts sections from marked or unmarked artboard HTML. */
export function extractDesignSections(html: string): ExtractedDesignDoc | undefined {
	const { css, body } = splitStyleAndMarkup(html);
	const pageClass = firstWrapperClass(body);
	const marked = [...body.matchAll(markedSectionRe)];
	if (marked.length >= 2) {
		const sections: DesignSectionSpec[] = marked.map((m) => {
			const id = m[1],
				sourceHtml = m[2].trim();
			const { title } = labelBlock(sourceHtml, 0);
			return { id, title, kind: inferKind(id, sourceHtml), spec: `Adapt section "${title}" (${id}).`, sourceHtml };
		});
		return { pageClass, sharedCss: css, sections };
	}
	let blocks = topLevelBlocks(body);
	let resolvedClass = pageClass;
	if (blocks.length === 1) {
		const unwrapped = unwrapOuterContainer(blocks[0]);
		resolvedClass = unwrapped.pageClass;
		const innerBlocks = topLevelBlocks(unwrapped.inner);
		if (innerBlocks.length >= 2) blocks = innerBlocks;
	}
	if (blocks.length < 2) return undefined;
	const packed = packBlocks(blocks);
	const usedIds = new Set<string>();
	const sections: DesignSectionSpec[] = packed.map((sourceHtml, i) => {
		const base = labelBlock(sourceHtml, i);
		let id = base.id;
		for (let n = 2; usedIds.has(id); n++) id = `${base.id}-${n}`;
		usedIds.add(id);
		return {
			id,
			title: base.title,
			kind: inferKind(id, sourceHtml),
			spec: `Adapt section "${base.title}" for this layout.`,
			sourceHtml
		};
	});
	return { pageClass: resolvedClass, sharedCss: css, sections };
}

/** Separates embedded desktop HTML appended by layoutBrief from the concise request text. */
export function extractEmbeddedHtml(brief: string): { text: string; html?: string } {
	const markers = ['<!doctype', '<style', '<!-- harness-section:start:'];
	const idx = markers
		.map((m) => brief.toLowerCase().indexOf(m))
		.filter((n) => n >= 0)
		.sort((a, b) => a - b)[0];
	if (idx === undefined) return { text: brief };
	const html = brief.slice(idx).trim();
	if (html.length < 400) return { text: brief };
	return { text: brief.slice(0, idx).trim(), html };
}

/** Compacts a long brief to keep per-section and outline prompts strictly bounded. */
export function compactDesignBrief(brief: string): string {
	const { text } = extractEmbeddedHtml(brief);
	if (text.length <= designSplitBudgets.maxCompactBriefChars) return text;
	return text.slice(0, designSplitBudgets.maxCompactBriefChars).trim();
}

/** Unescapes model-emitted double-escaped JSON string literals (literal \\n / \\") in CSS/HTML. */
export function unescapeDoubleEscaped(raw: string): string {
	const trimmed = raw.trim();
	if (!trimmed || /[\r\n]/.test(trimmed) || trimmed.replace(/\\./g, '').includes('"')) return raw;
	const looksEscaped =
		/<[a-zA-Z][\w-]*\b[^>]*=\\"/.test(trimmed) || />\\n\s*</.test(trimmed) || /[{};]\\n/.test(trimmed);
	if (!looksEscaped) return raw;
	try {
		const parsed: unknown = JSON.parse(`"${trimmed}"`);
		return typeof parsed === 'string' ? parsed : raw;
	} catch {
		return raw;
	}
}

/** Deterministically assembles section CSS and HTML into one complete or content-only artboard. */
export function assembleSectionArtboard(
	outline: { title: string; pageClass: string; sharedCss: string },
	sections: SectionDrawResult[],
	options: { size: ArtboardSize; hasSharedShell: boolean }
): { title: string; html: string } {
	const cssParts = [outline.sharedCss, ...sections.map((s) => s.css)]
		.map((c) => unescapeDoubleEscaped(c).replace(/<\/?style\b[^>]*>/gi, '').trim())
		.filter(Boolean);
	const style = `<style>\n${cssParts.join('\n')}\n</style>`;
	const body = sections
		.map((s) => `<!-- harness-section:start:${s.id} -->\n${unescapeDoubleEscaped(s.html).trim()}\n<!-- harness-section:end:${s.id} -->`)
		.join('\n');
	const inner = `${style}\n<div class="${outline.pageClass}">\n${body}\n</div>`;
	if (options.hasSharedShell) return { title: outline.title, html: inner };
	const box = `${options.size.width}x${options.size.height}`;
	return {
		title: outline.title,
		html: `<!doctype html><meta name="artboard-size" content="${box}">${inner}`
	};
}

export {
	findForbiddenSectionTags,
	matchFailingSectionIds,
	sectionForbiddenTagFeedback
} from './designSectionMatch';
