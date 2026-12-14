import { describe, expect, test } from 'vitest';
import { rewritePreviewHref, rewritePreviewHtmlHrefs } from '../../src/utils/previewHrefRewrite';

describe('previewHrefRewrite', () => {
	test('prefixes root-relative app routes without double-prefixing', () => {
		expect(rewritePreviewHref('/home')).toBe('/preview/home');
		expect(rewritePreviewHref('/needs-you')).toBe('/preview/needs-you');
		expect(rewritePreviewHref('/needs-you/ask-1')).toBe('/preview/needs-you/ask-1');
		expect(rewritePreviewHref('/tasks?status=blocked')).toBe('/preview/tasks?status=blocked');
		expect(rewritePreviewHref('/projects/reports-portal/parts/factories')).toBe(
			'/preview/projects/reports-portal/parts/factories'
		);
		expect(rewritePreviewHref('/')).toBe('/preview/home');
		// Already prefixed — never double-prefix
		expect(rewritePreviewHref('/preview')).toBe('/preview');
		expect(rewritePreviewHref('/preview/home')).toBe('/preview/home');
		expect(rewritePreviewHref('/preview/tasks?status=blocked')).toBe('/preview/tasks?status=blocked');
	});

	test('leaves /api, static assets, external links, hashes, and empty prefix untouched', () => {
		expect(rewritePreviewHref('/api/tasks')).toBe('/api/tasks');
		expect(rewritePreviewHref('/api')).toBe('/api');
		expect(rewritePreviewHref('/_app/immutable/entry.js')).toBe('/_app/immutable/entry.js');
		expect(rewritePreviewHref('/part-previews/abc-thumb.webp')).toBe('/part-previews/abc-thumb.webp');
		expect(rewritePreviewHref('/favicon.svg')).toBe('/favicon.svg');
		expect(rewritePreviewHref('https://example.com/tasks')).toBe('https://example.com/tasks');
		expect(rewritePreviewHref('//cdn.example.com/x')).toBe('//cdn.example.com/x');
		expect(rewritePreviewHref('mailto:test@example.com')).toBe('mailto:test@example.com');
		expect(rewritePreviewHref('#section')).toBe('#section');
		expect(rewritePreviewHref('/tasks', '')).toBe('/tasks');
	});

	test('rewrites only <a href> attributes in SSR HTML, not <link> or data-href', () => {
		const input =
			'<link rel="stylesheet" href="/app.css">' +
			'<a class="nav" href="/needs-you">Needs you</a>' +
			'<a data-href="/tasks" href="/tasks/t-1">Task</a>' +
			'<a href="/preview/projects">Already</a>' +
			'<a href="/api/auth/logout">API</a>' +
			'<a href="https://example.com">Ext</a>';
		const out = rewritePreviewHtmlHrefs(input, '/preview');
		expect(out).toContain('<link rel="stylesheet" href="/app.css">');
		expect(out).toContain('<a class="nav" href="/preview/needs-you">Needs you</a>');
		expect(out).toContain('<a data-href="/tasks" href="/preview/tasks/t-1">Task</a>');
		expect(out).toContain('<a href="/preview/projects">Already</a>');
		expect(out).toContain('<a href="/api/auth/logout">API</a>');
		expect(out).toContain('<a href="https://example.com">Ext</a>');
	});
});
