const NON_ROUTE_SLUGS = new Set([
	'more',
	'menu',
	'account',
	'chief',
	'scope',
	'work',
	'personal',
	'close',
	'back'
]);

const CONTENT_NAV_ROUTES: Array<[RegExp, string]> = [
	[/^(?:open\s+inbox|needs\s+you)$/i, '/needs-you'],
	[/^(?:view\s+task|open\s+task)$/i, '/tasks/:id'],
	[/^(?:view\s+tasks|tasks)$/i, '/tasks'],
	[/^(?:view\s+agents|agents)$/i, '/agents'],
	[/^(?:open\s+project)$/i, '/projects/:id'],
	[/^(?:projects)$/i, '/projects'],
	[/^(?:open\s+steps)$/i, '/plans/:id'],
	[/^(?:back\s+to\s+home)$/i, '/home']
];

function slugToRoute(raw: string): string | undefined {
	const slug = raw
		.trim()
		.replace(/^[#/]+/, '')
		.toLowerCase()
		.replace(/[^a-z0-9/_:-]+/g, '');
	if (!slug || NON_ROUTE_SLUGS.has(slug)) return undefined;
	return '/' + slug;
}

function firstNonEmpty(values: unknown[]): string {
	for (const v of values) {
		if (typeof v === 'string' && v.trim()) return v.trim();
	}
	return '';
}

function contentNavRoute(
	row: Record<string, unknown>,
	attrs: Record<string, unknown>
): string | undefined {
	const tag = firstNonEmpty([row.tag, row.tagName]).toLowerCase();
	if (
		(tag && tag !== 'button' && tag !== 'a') ||
		firstNonEmpty([row.field, row.dataField, attrs['data-field']])
	)
		return undefined;
	const raw = firstNonEmpty([row.label, row.text, attrs['aria-label'], attrs.title]);
	if (!raw) return undefined;
	const cleaned = raw
		.replace(/[←→↗]+/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	return CONTENT_NAV_ROUTES.find(([re]) => re.test(cleaned))?.[1];
}

function rowAttrs(row: Record<string, unknown>): Record<string, unknown> {
	return row.attributes && typeof row.attributes === 'object' && !Array.isArray(row.attributes)
		? (row.attributes as Record<string, unknown>)
		: {};
}

function routeFromSelector(selector: string): string | undefined {
	const navMatch = /#nav-([a-z0-9_-]+)/i.exec(selector);
	if (navMatch) return slugToRoute(navMatch[1]);
	return /#brand-logo\b/i.test(selector) ? '/home' : undefined;
}

export function inferRoutePath(row: Record<string, unknown>): string | undefined {
	const attrs = rowAttrs(row);
	const explicit = firstNonEmpty([row.route, attrs['data-page']]);
	if (explicit) return slugToRoute(explicit);
	const href = firstNonEmpty([row.href, attrs.href]);
	if (href.startsWith('/') || href.startsWith('#')) return slugToRoute(href);
	const sel = firstNonEmpty([row.selector]);
	return (sel ? routeFromSelector(sel) : undefined) ?? contentNavRoute(row, attrs);
}

export function canonicalSelectorId(selector: string): string | undefined {
	const match = /#([A-Za-z0-9_-]+)/.exec(selector);
	return match ? `#${match[1]}` : undefined;
}

const SHELL_CHROME_ID_RE = /^#(brand-logo|scope-[\w-]+|account-btn|nav-[\w-]+|chief-btn)$/i;

export function isShellChromeSelector(selector: string, attrs?: Record<string, unknown>): boolean {
	if (attrs?.['data-context-frame'] === 'true') return true;
	const id = canonicalSelectorId(selector);
	return Boolean(id && SHELL_CHROME_ID_RE.test(id));
}
