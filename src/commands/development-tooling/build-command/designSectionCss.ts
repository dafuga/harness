// @harness-uid u_kw7hf3onif
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';

const sharedCssStartMarker = '/* harness-shared-css:start */';
const sharedCssEndMarker = '/* harness-shared-css:end */';
const markedSharedCssRe =
	/\/\*\s*harness-shared-css:start\s*\*\/([\s\S]*?)\/\*\s*harness-shared-css:end\s*\*\//;
const markedSectionCssRe =
	/\/\*\s*harness-section-css:start:([\w-]+)\s*\*\/([\s\S]*?)\/\*\s*harness-section-css:end:\1\s*\*\//g;
const oversizedWidthRe =
	/(^|[;{\s])(min-)?width\s*:\s*(\d+(?:\.\d+)?)px(?=(?:\s*!important)?\s*[;}])/gi;
const fixedHeightRe = /(^|[;\s])height\s*:\s*(\d+(?:\.\d+)?)px(?=(?:\s*!important)?\s*[;}])/gi;

/** Wraps outline sharedCss in markers so cross-layout extraction keeps base rules without desktop section CSS. */
export function wrapSharedCss(css: string): string {
	const clean = css.replace(/\/\*\s*harness-shared-css:(?:start|end)\s*\*\//g, '').trim();
	if (!clean) return '';
	return `${sharedCssStartMarker}\n${clean}\n${sharedCssEndMarker}`;
}

/** Extracts the marked sharedCss block from an assembled artboard's style sheet, if present. */
export function extractMarkedSharedCss(css: string): string | undefined {
	const match = markedSharedCssRe.exec(css);
	return match ? match[1].trim() : undefined;
}

/** Extracts per-section CSS blocks wrapped in `harness-section-css` markers by section ID. */
export function extractMarkedSectionCss(css: string): Map<string, string> {
	const map = new Map<string, string>();
	for (const match of css.matchAll(markedSectionCssRe)) {
		map.set(match[1], match[2].trim());
	}
	return map;
}

/** Strips per-section CSS marker blocks from a combined stylesheet. */
export function stripMarkedSectionCss(css: string): string {
	return css.replace(markedSectionCssRe, '').trim();
}

/** Extracts undefined custom property names (`--foo`) reported by `checkArtboard`'s `undefinedFailure`. */
export function extractUndefinedVarNames(failure: string): string[] {
	const match = /never defines\s+([\s\S]*?)\s+but reads/i.exec(failure);
	if (!match) return [];
	return [...match[1].matchAll(/--[\w-]+/g)].map((m) => m[0]);
}

/** Unwraps `var(--unset, fallback)` to `fallback` and drops fallback-less declarations reading `unsetVars`. */
export function healUndefinedVarsInCss(css: string, unsetVars: string[]): string {
	if (!unsetVars.length || !css.trim()) return css;
	let next = css;
	for (const name of unsetVars) {
		const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		next = next.replace(new RegExp(`var\\(\\s*${esc}\\s*,\\s*([^()]+?)\\s*\\)`, 'g'), '$1');
		next = next.replace(
			new RegExp(`(?:^|(?<=[;{]))\\s*[\\w-]+\\s*:[^;{}]*var\\(\\s*${esc}\\b[^;{}]*;?`, 'g'),
			''
		);
	}
	return next;
}

function wrapSectionCss(entry: string | { id: string; css: string }): string {
	if (typeof entry === 'string') return cleanStyleBlock(entry);
	const clean = cleanStyleBlock(entry.css)
		.replace(/\/\*\s*harness-section-css:(?:start|end):[\w-]+\s*\*\//g, '')
		.trim();
	if (!clean) return '';
	return `/* harness-section-css:start:${entry.id} */\n${clean}\n/* harness-section-css:end:${entry.id} */`;
}

function adaptPageHeight(css: string, size: ArtboardSize, pageClass?: string): string {
	const primary = pageClass?.trim().split(/\s+/)[0];
	if (!primary) return css;
	const escaped = primary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const ruleRe = new RegExp(`(\\.${escaped}(?:\\.[\\w-]+)*\\s*\\{)([^}]*)(\\})`, 'g');
	return css.replace(ruleRe, (_full, open: string, body: string, close: string) => {
		const next = body.replace(fixedHeightRe, (match, lead: string, px: string) =>
			Number(px) >= 600 && Number(px) !== size.height
				? `${lead}min-height: ${size.height}px; height: auto`
				: match
		);
		return `${open}${next}${close}`;
	});
}

/** Adapts desktop-authored sharedCss so fixed widths wider than the target artboard cannot overflow it. */
export function adaptSharedCssForSize(css: string, size: ArtboardSize, pageClass?: string): string {
	if (!css.trim()) return css;
	const clampedWidth = css.replace(
		oversizedWidthRe,
		(match, lead: string, minPrefix: string | undefined, px: string) => {
			if (Number(px) <= size.width) return match;
			return minPrefix ? `${lead}min-width: 0` : `${lead}width: 100%`;
		}
	);
	return adaptPageHeight(clampedWidth, size, pageClass);
}

const styleTagRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;

/** Extracts concatenated <style> CSS and stripped inner body HTML from an artboard document. */
export function splitStyleAndMarkup(html: string): { css: string; body: string } {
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

const decodeEscapedWs = (seq: string) =>
	seq.replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t');

function unescapeCssWhitespace(css: string): string {
	return css.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\\[nrt]/g, (token) =>
		token.startsWith('\\') ? decodeEscapedWs(token) : token
	);
}

function unescapeMarkupWhitespace(html: string): string {
	return html
		.replace(/^(?:[ \t]*\\[nrt])+[ \t]*/g, decodeEscapedWs)
		.replace(/[ \t]*(?:\\[nrt][ \t]*)+$/g, decodeEscapedWs)
		.replace(/>([ \t]*(?:\\[nrt][ \t]*)+)/g, (_, ws: string) => '>' + decodeEscapedWs(ws))
		.replace(/((?:[ \t]*\\[nrt])+[ \t]*)</g, (_, ws: string) => decodeEscapedWs(ws) + '<');
}

function unescapePartialHtmlAndCss(raw: string): string {
	if (!/\\[nrt]/.test(raw)) return raw;
	if (!/<\/?[a-zA-Z][\w-]*\b/.test(raw)) {
		return /[{};]/.test(raw) ? unescapeCssWhitespace(raw) : raw;
	}
	return raw
		.split(/(<style\b[^>]*>[\s\S]*?<\/style>)/gi)
		.map((part, i) =>
			i % 2 === 1
				? part.replace(
						/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/i,
						(_, open: string, css: string, close: string) =>
							`${open}${unescapeCssWhitespace(css)}${close}`
					)
				: unescapeMarkupWhitespace(part)
		)
		.join('');
}

/** Unescapes model-emitted double-escaped JSON string literals (literal \\n / \\") in CSS/HTML. */
export function unescapeDoubleEscaped(raw: string): string {
	const trimmed = raw.trim();
	if (!trimmed) return raw;
	if (!/[\r\n]/.test(trimmed) && !trimmed.replace(/\\./g, '').includes('"')) {
		const looksEscaped =
			/<[a-zA-Z][\w-]*\b[^>]*=\\"/.test(trimmed) ||
			/>\\n\s*</.test(trimmed) ||
			/[{};]\\n/.test(trimmed);
		if (looksEscaped) {
			try {
				const parsed: unknown = JSON.parse(`"${trimmed}"`);
				if (typeof parsed === 'string') return unescapePartialHtmlAndCss(parsed);
			} catch {
				// Fall through to partial unescaping below.
			}
		}
	}
	return unescapePartialHtmlAndCss(raw);
}

function cleanStyleBlock(css: string): string {
	return unescapeDoubleEscaped(css)
		.replace(/<\/?style\b[^>]*>/gi, '')
		.trim();
}

/** Builds the assembled <style> tag with size-adapted sharedCss markers followed by section CSS. */
export function buildSectionStyleTag(
	sharedCss: string,
	sectionCssList: Array<string | { id: string; css: string }>,
	size: ArtboardSize,
	options: string | { pageClass: string; extraBaseCss?: string }
): string {
	const pageClass = typeof options === 'string' ? options : options.pageClass;
	const extraBaseCss = typeof options === 'string' ? '' : (options.extraBaseCss ?? '');
	const primary = pageClass.trim().split(/\s+/)[0];
	const padRule = extraBaseCss ? '' : `;padding:${size.width <= 480 ? '16px' : '20px 24px'}`;
	const baseGap =
		primary && /^[\w-]+$/.test(primary)
			? `:where(.${primary}){display:flex;flex-direction:column;gap:16px${padRule};box-sizing:border-box}`
			: '';
	const shared = adaptSharedCssForSize(cleanStyleBlock(sharedCss), size, pageClass);
	const parts = [
		extraBaseCss,
		baseGap,
		wrapSharedCss(shared),
		...sectionCssList.map(wrapSectionCss)
	].filter(Boolean);
	return `<style>\n${parts.join('\n')}\n</style>`;
}
