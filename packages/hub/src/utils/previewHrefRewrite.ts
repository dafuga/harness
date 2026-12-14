const PASSTHROUGH_PREFIXES = [
	'/api/',
	'/_app/',
	'/part-previews/',
	'/favicon',
	'/manifest',
	'/robots'
];

/**
 * @pure Prefix root-relative app hrefs with the preview base path (e.g. `/preview`)
 * without double-prefixing or touching `/api`, static assets, or external links.
 */
export function rewritePreviewHref(href: string, prefix = '/preview'): string {
	if (!href || !href.startsWith('/') || href.startsWith('//')) return href;
	const cleanPrefix = prefix.replace(/\/+$/, '');
	if (!cleanPrefix) return href;
	if (
		href === cleanPrefix ||
		href.startsWith(`${cleanPrefix}/`) ||
		href.startsWith(`${cleanPrefix}?`) ||
		href.startsWith(`${cleanPrefix}#`)
	) {
		return href;
	}
	if (href === '/api' || PASSTHROUGH_PREFIXES.some((p) => href.startsWith(p))) {
		return href;
	}
	if (href === '/') return `${cleanPrefix}/home`;
	return `${cleanPrefix}${href}`;
}

/**
 * @pure Rewrite `<a href="...">` attributes in SSR HTML for preview routes only.
 * Leaves `<link>` tags, `data-href`, `/api`, assets, external URLs, and already-prefixed hrefs untouched.
 */
export function rewritePreviewHtmlHrefs(html: string, prefix = '/preview'): string {
	return html.replace(
		/<a\b([^>]*?\s)href=(["'])([^"']*)\2/gi,
		(_match, before: string, quote: string, href: string) =>
			`<a${before}href=${quote}${rewritePreviewHref(href, prefix)}${quote}`
	);
}
