// @harness-uid u_kw7hf3onif
const tokenCssRe =
	/\/\*\s*HARNESS_SHELL_TOKENS_START\s*\*\/[\s\S]*?\/\*\s*HARNESS_SHELL_TOKENS_END\s*\*\//g;
const frameCssRe =
	/\/\*\s*HARNESS_SHELL_FRAME_START\s*\*\/[\s\S]*?\/\*\s*HARNESS_SHELL_FRAME_END\s*\*\//g;

/** Escape text/attribute values interpolated into shared shell HTML. */
export const escHtml = (value: string): string =>
	value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');

function findClosingEnd(html: string, tag: string, afterOpen: number): number {
	const tokenRe = new RegExp(`<(\\/)?${tag}\\b[^>]*>`, 'gi');
	tokenRe.lastIndex = afterOpen;
	let depth = 1;
	let match: RegExpExecArray | null;
	while ((match = tokenRe.exec(html))) {
		if (match[1]) depth -= 1;
		else if (!match[0].endsWith('/>')) depth += 1;
		if (depth === 0) return match.index + match[0].length;
	}
	return -1;
}

function stripBalancedTag(
	html: string,
	openRe: RegExp,
	tag: string,
	keepIf?: (block: string) => boolean
): string {
	let out = html;
	let cursor = 0;
	while (cursor < out.length) {
		openRe.lastIndex = cursor;
		const open = openRe.exec(out);
		if (!open) break;
		const end = findClosingEnd(out, tag, open.index + open[0].length);
		if (end < 0) {
			cursor = open.index + open[0].length;
			continue;
		}
		const block = out.slice(open.index, end);
		if (keepIf?.(block)) {
			cursor = end;
			continue;
		}
		out = out.slice(0, open.index) + out.slice(end);
		cursor = open.index;
	}
	return out;
}

function extractBalancedInner(html: string, openRe: RegExp, tag: string): string | undefined {
	openRe.lastIndex = 0;
	const open = openRe.exec(html);
	if (!open) return undefined;
	const start = open.index + open[0].length;
	const end = findClosingEnd(html, tag, start);
	if (end < 0) return undefined;
	const closeTag = `</${tag}>`;
	const closeIdx = html.lastIndexOf(closeTag, end);
	return closeIdx >= start ? html.slice(start, closeIdx) : html.slice(start, end);
}

/** Extract page content and non-shell styles from an existing artboard for `--shell-only` re-rendering. */
export function extractPageContent(fullHtml: string): string {
	const styles: string[] = [];
	const sansStyles = fullHtml.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_m, css) => {
		const cleaned = String(css).replace(tokenCssRe, '').replace(frameCssRe, '').trim();
		if (cleaned) styles.push(cleaned);
		return '';
	});
	const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(sansStyles);
	const rawBody = bodyMatch ? bodyMatch[1] : sansStyles;
	const slotInner = extractBalancedInner(
		rawBody,
		/<div\b[^>]*class="[^"]*\bhub-shell-content\b[^"]*"[^>]*>/gi,
		'div'
	);
	let body = slotInner ?? rawBody;
	if (slotInner === undefined) {
		body = stripBalancedTag(body, /<aside\b[^>]*>/gi, 'aside');
		body = stripBalancedTag(
			body,
			/<nav\b[^>]*(?:data-harness-component=["']phone-tab-bar["']|class="[^"]*\b(?:tabbar|tabs|phone-tab-bar-bar)\b[^"]*")[^>]*>/gi,
			'nav'
		);
		for (const tag of ['header', 'div'] as const) {
			body = stripBalancedTag(
				body,
				new RegExp(`<${tag}\\b[^>]*class="[^"]*\\btopbar\\b[^"]*"[^>]*>`, 'gi'),
				tag,
				(block) => /<h1\b/i.test(block)
			);
		}
		if (/<(?:header|div)\b[^>]*class="[^"]*\btopbar\b[^"]*"[^>]*>/i.test(body)) {
			for (const tag of ['div', 'span'] as const) {
				body = stripBalancedTag(
					body,
					new RegExp(`<${tag}\\b[^>]*class="[^"]*\\b(?:brand|sidebar-brand)\\b[^"]*"[^>]*>`, 'gi'),
					tag
				);
			}
		}
	}
	const styleTags = styles.map((s) => `<style>${s}</style>`).join('\n');
	return styleTags ? `${styleTags}\n${body.trim()}` : body.trim();
}
