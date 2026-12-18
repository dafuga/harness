// @harness-uid u_kw7hf3onif
import { resolveDesignArtboards } from './uiWiringArtboards';

export interface ExtractedDataField {
	tag: string;
	selector: string;
	field: string;
	component?: string;
	list?: { itemFields: string[] };
	operations?: { label: string; selectors: string[] }[];
	label: string;
}

function stripTags(html: string): string {
	return html
		.replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&middot;|&#183;/gi, '·')
		.replace(/&rarr;|&larr;|&nbsp;|&#\d+;|&[a-z]+;/gi, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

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

function attribute(tag: string, key: string) {
	return new RegExp(`\\s${key}=["']([\\w-]+)["']`, 'i').exec(tag)?.[1];
}

function buttonSelector(tag: string) {
	const id = attribute(tag, 'id');
	const cls = attribute(tag, 'class');
	if (id) return '#' + id;
	return cls ? 'button.' + cls : '';
}

function rowData(html: string) {
	const fields = new Map<string, string>();
	for (const [, key, text] of html.matchAll(
		/<(?:h2|p|div)\b[^>]*class=["'][^"']*\bny-(q|state|project|kind)\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:h2|p|div)>/gi
	))
		fields.set(key === 'q' ? 'title' : key, stripTags(text));
	for (const [, key] of html.matchAll(/\sdata-field=["']([\w-]+)["']/gi)) fields.set(key, key);
	const buttons = [...html.matchAll(/(<button\b[^>]*>)([\s\S]*?)<\/button>/gi)].map(
		([, tag, body]) => ({
			label: stripTags(body),
			selector: buttonSelector(tag),
			action: attribute(tag, 'data-action')
		})
	);
	const signature = JSON.stringify([
		Array.from(fields.keys()),
		buttons.map((b) => [b.label, b.action]),
		[...html.matchAll(/\shref=["']([^"']*)/gi)].map((m) => m[1])
	]);
	return { fields, buttons, signature };
}

function sameRows(rows: ReturnType<typeof rowData>[]) {
	return (
		rows.length > 1 &&
		rows[0].fields.size > 0 &&
		rows.every((row) => row.signature === rows[0].signature)
	);
}

function extractGridFields(content: string, out: ExtractedDataField[]) {
	for (const [, tag, body] of content.matchAll(/(<[uo]l\b[^>]*>)([\s\S]*?)<\/[uo]l>/gi)) {
		const name = attribute(tag, 'data-list');
		if (!name && !/class=["'][^"']*\bny-grid\b/.test(tag)) continue;
		const rows = [...body.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => rowData(m[1]));
		const first = rows[0];
		const repeated = sameRows(rows);
		const selector = name ? `[data-list="${name}"]` : 'main .ny-grid';
		if (name || repeated) {
			const field = name ?? attribute(tag, 'id') ?? 'items';
			const itemFields = [...new Set(rows.flatMap((row) => Array.from(row.fields.keys())))];
			const operations = repeated
				? first.buttons.flatMap(({ label }, i) => {
						const selectors = rows.flatMap((row) =>
							row.buttons[i].selector ? [row.buttons[i].selector] : []
						);
						return label && selectors.length === rows.length ? [{ label, selectors }] : [];
					})
				: [];
			out.push({
				tag: tag.slice(1, 3),
				selector,
				field,
				label: field,
				list: { itemFields },
				component: attribute(tag, 'data-component'),
				operations
			});
			continue;
		}
		rows.forEach(({ fields }, i) => {
			for (const [key, label] of fields) {
				if (!label || !['title', 'state'].includes(key)) continue;
				const title = key === 'title';
				out.push({
					tag: title ? 'h2' : 'div',
					selector: `${selector} > li:nth-of-type(${i + 1}) .ny-${title ? 'q' : 'state'}`,
					field: label,
					label
				});
			}
		});
	}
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
