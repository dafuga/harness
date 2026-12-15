// @harness-uid u_kw7hf3onif
import { boardControls } from './uiWiringViews';
import { z } from 'zod';
import { indexedRoute } from './uiWiringInventory';
import { resolveDesignArtboards } from './uiWiringArtboards';

export interface ExtractedDataField {
	tag: string;
	selector: string;
	field: string;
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

function extractGridFields(content: string, out: ExtractedDataField[], seen: Set<string>): void {
	const liRe = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
	let match: RegExpExecArray | null;
	let idx = 0;
	while ((match = liRe.exec(content)) !== null) {
		idx += 1;
		const item = match[1];
		const qMatch = /<h2\b[^>]*class="[^"]*\bny-q\b[^"]*"[^>]*>([\s\S]*?)<\/h2>/i.exec(item);
		if (qMatch) {
			const label = stripTags(qMatch[1]);
			const selector = `main .ny-grid > li:nth-of-type(${idx}) .ny-q`;
			if (label && !seen.has(selector)) {
				seen.add(selector);
				out.push({ tag: 'h2', selector, field: label, label });
			}
		}
		const stateMatch = /<div\b[^>]*class="[^"]*\bny-state\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(
			item
		);
		if (stateMatch) {
			const label = stripTags(stateMatch[1]);
			const selector = `main .ny-grid > li:nth-of-type(${idx}) .ny-state`;
			if (label && !seen.has(selector)) {
				seen.add(selector);
				out.push({ tag: 'div', selector, field: label, label });
			}
		}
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
	extractGridFields(content, out, seen);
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
	if (input.kind === 'component') return extractShellDataFields(preferred.html);
	return extractHtmlDataFields(preferred.html);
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

export function recoverControls(
	root: string,
	board: Record<string, unknown>,
	raw: unknown[],
	owners: { kind: string; name: string }[]
) {
	const boards = resolveDesignArtboards(root, { manifest: board }, '');
	const html = (boards.find((b) => b.viewport === 'desktop') ?? boards[0])?.html;
	if (!html || !owners.length) return raw;
	let controls;
	try {
		controls = boardControls(html, stripTags);
	} catch {
		return raw;
	}
	const routes = new Set(owners.filter((o) => o.kind === 'live-route').map((o) => o.name));
	const target = String(board.page ?? '');
	return raw.flatMap((item): unknown[] => {
		const row = z.record(z.string(), z.unknown()).safeParse(item).data;
		const key = String(row?.selector);
		const matches = controls.get(key);
		if (!row || !matches || row.action || row.route || row.href) return [item];
		const expanded = matches.map((m, i) => {
			const route =
				row.tag === 'a' ? indexedRoute(routes, target, key, { ...m, index: i }) : undefined;
			return {
				...row,
				label: m.label,
				selector: matches.length === 1 ? key : m.selector,
				...(route ? { route } : {})
			};
		});
		const route = repeatedDetail(expanded);
		if (route) {
			const label = route.includes('/pages/') ? 'Open page' : 'Open factory';
			return [{ ...row, label, route }];
		}
		return expanded;
	});
}

function repeatedDetail(rows: { route?: string }[]) {
	const route = rows[0]?.route;
	return route?.endsWith('/:partId') && rows.every((row) => row.route === route)
		? route
		: undefined;
}
