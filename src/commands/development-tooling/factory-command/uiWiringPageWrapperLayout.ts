/**
 * Normalizes outermost page-wrapper layout so `HubPagesShell` owns the one
 * content edge and horizontal padding:
 * - Strips horizontal centering (`margin: ... auto`, `margin-inline: auto`),
 *   page-level `max-width`, and horizontal padding (`padding-left/right/inline`)
 *   ONLY from `<main>` or its single direct `<div>` wrapper.
 * - Inner elements (`.empty`, `.icon`, `.dialog`, `.modal`, cards, etc.) keep
 *   their own centering, padding, and `max-width` untouched.
 * - Reading pages keep their content card at `max-width: 960px`, left-aligned.
 */

const READING_PAGE_CARD_SELECTORS: Record<string, string> = {
	HubNeedsYouListPage: 'main ul.asks-list',
	HubNeedsYouAnswerPage: 'main .ny-card',
	HubSettingsPage: 'main section.card',
	HubTaskDetailPage: 'main .ny-task-card',
	HubProjectDetailPage: 'main .hx-detail-card',
	HubRemindersPage: 'main .card'
};

function findSingleMainDivWrapper(html: string): {
	wrapperClasses: string[];
	wrapperTagStart: number;
	wrapperTagEnd: number;
} | null {
	const mainOpen = /<main\b[^>]*>/i.exec(html);
	if (!mainOpen) return null;
	const afterMain = mainOpen.index + mainOpen[0].length;
	const rest = html.slice(afterMain);
	const firstDiv = /^\s*(?:<!--[\s\S]*?-->\s*)*(<div\b([^>]*)>)/i.exec(rest);
	if (!firstDiv) return null;
	const divOpenStart = afterMain + firstDiv[0].length - firstDiv[1].length;
	const divOpenEnd = afterMain + firstDiv[0].length;
	const tagRe = /<\/?div\b[^>]*>/gi;
	tagRe.lastIndex = divOpenEnd;
	let depth = 1;
	let closeEnd = -1;
	let m: RegExpExecArray | null;
	while ((m = tagRe.exec(html)) !== null) {
		if (m[0].startsWith('</')) depth--;
		else if (!m[0].endsWith('/>')) depth++;
		if (depth === 0) {
			closeEnd = m.index + m[0].length;
			break;
		}
	}
	if (closeEnd < 0) return null;
	const trailing = html.slice(closeEnd);
	if (!/^\s*(?:<!--[\s\S]*?-->\s*)*<\/main\s*>/i.test(trailing)) return null;
	const classMatch = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(firstDiv[2] ?? '');
	const rawClasses = (classMatch?.[1] ?? classMatch?.[2] ?? '').trim();
	const wrapperClasses = rawClasses ? rawClasses.split(/\s+/).filter(Boolean) : [];
	return { wrapperClasses, wrapperTagStart: divOpenStart, wrapperTagEnd: divOpenEnd };
}

function isOutermostWrapperSelector(selector: string, wrapperClasses: readonly string[]): boolean {
	const clean = selector.trim().replace(/\s+/g, ' ');
	if (/^main(?:\.[a-zA-Z0-9_-]+)*$/i.test(clean)) return true;
	if (wrapperClasses.length === 0) return false;
	for (const cls of wrapperClasses) {
		const escaped = cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const re = new RegExp(`^(?:main(?:\\.[a-zA-Z0-9_-]+)*\\s*(?:>\\s*)?)?(?:div)?\\.${escaped}$`, 'i');
		if (re.test(clean)) return true;
	}
	return false;
}

function zeroHorizontalPadding(value: string): string {
	const tokens = value.trim().split(/\s+/).filter(Boolean);
	if (tokens.length === 1) return `${tokens[0]} 0`;
	if (tokens.length === 2) return `${tokens[0]} 0`;
	if (tokens.length === 3) return `${tokens[0]} 0 ${tokens[2]}`;
	if (tokens.length === 4) return `${tokens[0]} 0 ${tokens[2]} 0`;
	return value;
}

function stripWrapperDecls(decls: string): string {
	return decls
		.replace(/\bmax-width\s*:\s*[^;{}]+;?/gi, '')
		.replace(/\bmargin-inline\s*:\s*auto\s*;?/gi, 'margin-inline:0;')
		.replace(/\bmargin-(?:left|right)\s*:\s*auto\s*;?/gi, (m) => m.replace(/auto/i, '0'))
		.replace(
			/\bmargin\s*:\s*([^\s;{}]+)\s+auto(?:\s+([^\s;{}]+)(?:\s+auto)?)?\s*;?/gi,
			(_all, top: string, bottom?: string) => (bottom ? `margin:${top} 0 ${bottom};` : `margin:${top} 0;`)
		)
		.replace(/\bpadding-inline(?:-(?:start|end))?\s*:\s*[^;{}]+;?/gi, 'padding-inline:0;')
		.replace(/\bpadding-(?:left|right)\s*:\s*[^;{}]+;?/gi, (m) => `${m.split(':')[0]}:0;`)
		.replace(/\bpadding\s*:\s*([^;{}]+);?/gi, (_all, val: string) => `padding:${zeroHorizontalPadding(val)};`);
}

function findMatchingBrace(css: string, openIndex: number): number {
	let depth = 0;
	let inComment = false;
	for (let i = openIndex; i < css.length; i++) {
		if (inComment) {
			if (css[i] === '*' && css[i + 1] === '/') {
				inComment = false;
				i++;
			}
			continue;
		}
		if (css[i] === '/' && css[i + 1] === '*') {
			inComment = true;
			i++;
			continue;
		}
		if (css[i] === '{') depth++;
		else if (css[i] === '}') {
			depth--;
			if (depth === 0) return i;
		}
	}
	return -1;
}

function rewriteCssBlock(css: string, wrapperClasses: readonly string[]): string {
	let out = '';
	let i = 0;
	while (i < css.length) {
		const commentStart = css.indexOf('/*', i);
		const braceIdx = css.indexOf('{', i);
		if (braceIdx < 0) {
			out += css.slice(i);
			break;
		}
		if (commentStart >= 0 && commentStart < braceIdx) {
			const commentEnd = css.indexOf('*/', commentStart + 2);
			if (commentEnd < 0) {
				out += css.slice(i);
				break;
			}
			out += css.slice(i, commentEnd + 2);
			i = commentEnd + 2;
			continue;
		}
		const closeIdx = findMatchingBrace(css, braceIdx);
		if (closeIdx < 0) {
			out += css.slice(i);
			break;
		}
		const prelude = css.slice(i, braceIdx);
		const body = css.slice(braceIdx + 1, closeIdx);
		const trimmed = prelude.trim();
		if (trimmed.startsWith('@')) {
			const inner = /^@(?:media|supports|layer|container)\b/i.test(trimmed)
				? rewriteCssBlock(body, wrapperClasses)
				: body;
			out += `${prelude}{${inner}}`;
		} else {
			const selectors = prelude.split(',');
			const wrapperSels = selectors.filter((s) => isOutermostWrapperSelector(s, wrapperClasses));
			const otherSels = selectors.filter((s) => !isOutermostWrapperSelector(s, wrapperClasses));
			if (wrapperSels.length === 0) {
				out += `${prelude}{${body}}`;
			} else if (otherSels.length === 0) {
				out += `${prelude}{${stripWrapperDecls(body)}}`;
			} else {
				const lead = prelude.match(/^\s*/)?.[0] ?? '';
				out += `${lead}${wrapperSels.map((s) => s.trim()).join(', ')}{${stripWrapperDecls(body)}}`;
				out += `${lead}${otherSels.map((s) => s.trim()).join(', ')}{${body}}`;
			}
		}
		i = closeIdx + 1;
	}
	return out;
}

function stripInlineStyleOnTag(tag: string): string {
	return tag.replace(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i, (_full, d1?: string, d2?: string) => {
		const quote = d1 !== undefined ? '"' : "'";
		const next = stripWrapperDecls(d1 ?? d2 ?? '').trim();
		return next ? `style=${quote}${next}${quote}` : '';
	});
}

export function stripOutermostPageWrapperLayout(
	html: string,
	css: string,
	target?: string
): { html: string; css: string } {
	const wrapper = findSingleMainDivWrapper(html);
	const wrapperClasses = wrapper?.wrapperClasses ?? [];
	let nextCss = rewriteCssBlock(css, wrapperClasses);
	const readingCardSel = target ? READING_PAGE_CARD_SELECTORS[target] : undefined;
	if (readingCardSel) {
		const marker = `/* reading-card-edge:${target} */`;
		if (!nextCss.includes(marker)) {
			nextCss = `${nextCss}\n${marker}\n${readingCardSel} { max-width: 960px; width: 100%; margin-left: 0; margin-right: 0; }`;
		}
	}
	const touchMarker = '/* phone-touch-target-44px */';
	if (
		!nextCss.includes(touchMarker) &&
		/(?:id=["']pg-(?:needs-you|tasks|projects|submit-answer)["']|class=["'][^"']*ny-back|class=["'][^"']*ex-(?:crumb|tabs))/i.test(html)
	) {
		nextCss = `${nextCss}\n${touchMarker}\n@media (max-width: 760px) { main a#pg-needs-you, main a#pg-tasks, main a#pg-projects, main a.ny-back, main nav.ex-crumb a, main nav.ex-tabs a { min-width: 44px; min-height: 44px; display: inline-flex; align-items: center; justify-content: flex-start; padding-left: 0; } main button#pg-submit-answer { min-height: 44px; } }`;
	}

	let nextHtml = html;
	if (wrapper) {
		const openTag = nextHtml.slice(wrapper.wrapperTagStart, wrapper.wrapperTagEnd);
		const cleaned = stripInlineStyleOnTag(openTag);
		if (cleaned !== openTag) {
			nextHtml = nextHtml.slice(0, wrapper.wrapperTagStart) + cleaned + nextHtml.slice(wrapper.wrapperTagEnd);
		}
	}
	nextHtml = nextHtml.replace(/<main\b[^>]*>/i, (tag) => stripInlineStyleOnTag(tag));
	return { html: nextHtml, css: nextCss };
}
