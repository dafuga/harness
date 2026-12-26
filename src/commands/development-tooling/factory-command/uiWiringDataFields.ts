// @harness-uid u_kw7hf3onif
import { resolveDesignArtboards } from './uiWiringArtboards';
import type { ExtractedDataField } from './uiWiringDataFields.types';
import { extractGridFields, stripTags } from './uiWiringGridFields';

export type { ExtractedDataField };

function pageContentSlice(html: string): string {
	const mStart = /<div\s+class="content design-page"[^>]*>/i.exec(html);
	if (mStart) {
		const rest = html.slice(mStart.index + mStart[0].length);
		const chief = rest.indexOf('<button id="chief-btn"');
		return chief >= 0 ? rest.slice(0, chief) : rest;
	}
	const mainMatch = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html);
	return mainMatch ? mainMatch[1] : '';
}

const SINGLE_PATTERNS: Array<{ tag: string; selector: string; re: RegExp; prefix?: string }> = [
	{
		tag: 'p',
		selector: 'main p.ny-quiet-line',
		re: /<p\b[^>]*class="[^"]*\bny-quiet-line\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i
	},
	{
		tag: 'span',
		selector: 'main .ny-head .hx-pill',
		re: /<span\b[^>]*class="[^"]*\bhx-pill\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
		prefix: 'Count '
	},
	{
		tag: 'span',
		selector: 'main .ny-status',
		re: /<span\b[^>]*class="[^"]*\bny-status\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
		prefix: 'Status: '
	},
	{
		tag: 'p',
		selector: 'main .ny-current-work p',
		re: /<div\b[^>]*class="[^"]*\bny-current-work\b[^"]*"[^>]*>[\s\S]*?<p\b[^>]*>([\s\S]*?)<\/p>/i
	},
	{
		tag: 'p',
		selector: 'main .ny-latest-note p',
		re: /<div\b[^>]*class="[^"]*\bny-latest-note\b[^"]*"[^>]*>[\s\S]*?<p\b[^>]*>([\s\S]*?)<\/p>/i
	}
];

function extractSingleFields(content: string, out: ExtractedDataField[], seen: Set<string>): void {
	for (const pat of SINGLE_PATTERNS) {
		const m = pat.re.exec(content);
		if (!m) continue;
		const text = stripTags(m[1]);
		if (!text || seen.has(pat.selector)) continue;
		seen.add(pat.selector);
		const label =
			pat.prefix && !text.toLowerCase().includes(pat.prefix.trim().toLowerCase())
				? `${pat.prefix}${text}`
				: text;
		out.push({ tag: pat.tag, selector: pat.selector, field: label, label });
	}
}

export function extractHtmlDataFields(html: string): ExtractedDataField[] {
	const content = pageContentSlice(html);
	if (!content) return [];
	const out: ExtractedDataField[] = [];
	const seen = new Set<string>();
	extractGridFields(content, out);
	extractSingleFields(content, out, seen);
	return out;
}

export function extractShellDataFields(html: string): ExtractedDataField[] {
	const out: ExtractedDataField[] = [];
	if (/id="account-btn"[^>]*>[\s\S]*?class="avatar"/i.test(html)) {
		out.push({
			tag: 'span',
			selector: '#account-btn .avatar',
			field: 'Account identity (name & avatar)',
			label: 'Account identity (name & avatar)'
		});
	}
	if (/class="scope"[^>]*>[\s\S]*?id="scope-work"/i.test(html)) {
		out.push({
			tag: 'div',
			selector: 'div.scope',
			field: 'Active scope (Work / Personal)',
			label: 'Active scope (Work / Personal)'
		});
	}
	return out;
}

export function extractArtboardDataFields(
	root: string,
	input: Record<string, unknown>,
	target: string
): ExtractedDataField[] {
	const boards = resolveDesignArtboards(root, input, target).filter(
		(b) => !b.state && !b.component
	);
	const preferred = boards.find((b) => b.viewport === 'desktop') ?? boards[0];
	if (!preferred) return [];
	if (input.kind === 'component')
		return [...extractShellDataFields(preferred.html), ...extractHtmlDataFields(preferred.html)];
	const fields = extractHtmlDataFields(preferred.html);
	for (const row of fields) {
		if (row.list && row.selector === 'main .ny-grid' && row.field === 'items')
			row.field = row.label = target.replace(/^Hub|Page$/g, '') || 'items';
	}
	return fields;
}

export function withArtboardData(
	root: string,
	input: Record<string, unknown>
): Record<string, unknown> {
	if (input.artboardDataFields) return input;
	const target = String(input['validated target name'] ?? input['target name'] ?? input.name ?? '');
	const fields = extractArtboardDataFields(root, input, target);
	return fields.length ? { ...input, artboardDataFields: fields } : input;
}
