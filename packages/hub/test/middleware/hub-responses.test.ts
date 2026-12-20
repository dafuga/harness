import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { HubResponsesMiddleware } from '../../src/lib/development-tooling/server-hooks/HubResponsesMiddleware';

test('native approval and project responses deny frames without disabling Google sign-in', () => {
	const response = new HubResponsesMiddleware().handle(new Response('<h1>Approve</h1>'));
	expect(response.headers.get('X-Frame-Options')).toBe('DENY');
	expect(response.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'");
	expect(response.headers.get('Cache-Control')).toBe('private, no-store');
	expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
});

test('Google sees only the embedding origin on HTML, including the Hub shell', () => {
	const middleware = new HubResponsesMiddleware();
	const headers = { 'Content-Type': 'text/html; charset=utf-8' };
	const html = middleware.handle(new Response('<html>', { headers }));
	expect(html.headers.get('Referrer-Policy')).toBe('strict-origin');
	const shell = readFileSync(new URL('../../src/app.html', import.meta.url), 'utf8');
	expect(shell).toContain('<meta name="referrer" content="strict-origin"');
});

test('redirects and JSON replies suppress referrers', () => {
	const middleware = new HubResponsesMiddleware();
	const redirect = new Response(null, {
		status: 303,
		headers: { 'Content-Type': 'text/html', Location: '/next' }
	});
	for (const response of [redirect, Response.json({})]) {
		expect(middleware.handle(response).headers.get('Referrer-Policy')).toBe('no-referrer');
	}
});
