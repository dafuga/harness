import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { test, vi } from 'vitest';
import type { ContainerCdpAdapter } from '../../src/adapters/execution-runtimes/ContainerCdpAdapter';
import { navigateViewer } from '../../src/services/execution-runtimes/container-viewer-gate-service/navigateViewer';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'service.execution-runtimes-container-viewer-gate-service-navigate-viewer';
const refusedHeaders = { 'cache-control': 'no-store', 'content-type': 'text/plain' };

function createFixture(
	rawBody: string,
	contentType = 'application/json',
	navigateFocused = vi.fn(() => Promise.resolve())
) {
	const request = Object.assign(Readable.from([rawBody]), {
		headers: { 'content-type': contentType }
	}) as unknown as IncomingMessage;
	const end = vi.fn();
	const writeHead = vi.fn(() => response);
	const response = { writeHead, end } as unknown as ServerResponse;
	const browser = { navigateFocused } as unknown as ContainerCdpAdapter;
	return { request, response, writeHead, end, browser, navigateFocused };
}

function recordState(
	state: string,
	cases: Array<{ name: string; input: unknown; output?: unknown; error?: string }>
) {
	recordExampleCases(
		{ unitId, symbol: 'navigateViewer', state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('Back, forward and reload are passed to the browser and answer 204', async () => {
	const actions = ['back', 'forward', 'reload'] as const;
	for (const action of actions) {
		const { request, response, writeHead, end, browser, navigateFocused } = createFixture(
			JSON.stringify({ action })
		);
		await navigateViewer(request, response, browser);
		expect(navigateFocused).toHaveBeenCalledTimes(1);
		expect(navigateFocused).toHaveBeenCalledWith(action, '');
		expect(writeHead).toHaveBeenCalledTimes(1);
		expect(writeHead).toHaveBeenCalledWith(204, { 'cache-control': 'no-store' });
		expect(end).toHaveBeenCalledTimes(1);
		expect(end).toHaveBeenCalledWith();
	}
	recordState(
		'toolbar-actions-navigate-the-focused-page',
		actions.map((action) => ({
			name: `${action} forwards to navigateFocused and replies 204`,
			input: { action },
			output: { status: 204, navigated: [action, ''] }
		}))
	);
});

test('Home opens about:blank', async () => {
	const { request, response, writeHead, end, browser, navigateFocused } = createFixture(
		JSON.stringify({ action: 'home' })
	);
	await navigateViewer(request, response, browser);
	expect(navigateFocused).toHaveBeenCalledTimes(1);
	expect(navigateFocused).toHaveBeenCalledWith('open', 'about:blank');
	expect(writeHead).toHaveBeenCalledTimes(1);
	expect(writeHead).toHaveBeenCalledWith(204, { 'cache-control': 'no-store' });
	expect(end).toHaveBeenCalledTimes(1);
	expect(end).toHaveBeenCalledWith();
	recordState('home-opens-about-blank', [
		{
			name: 'home opens about:blank and replies 204',
			input: { action: 'home' },
			output: { status: 204, navigated: ['open', 'about:blank'] }
		}
	]);
});

test('Open sends the normalized http(s) address', async () => {
	const pairs = [
		['https://example.com', 'https://example.com/'],
		['http://example.com/a b?q=1', 'http://example.com/a%20b?q=1']
	] as const;
	for (const [url, expected] of pairs) {
		const { request, response, writeHead, end, browser, navigateFocused } = createFixture(
			JSON.stringify({ action: 'open', url })
		);
		await navigateViewer(request, response, browser);
		expect(navigateFocused).toHaveBeenCalledTimes(1);
		expect(navigateFocused).toHaveBeenCalledWith('open', expected);
		expect(writeHead).toHaveBeenCalledTimes(1);
		expect(writeHead).toHaveBeenCalledWith(204, { 'cache-control': 'no-store' });
		expect(end).toHaveBeenCalledTimes(1);
		expect(end).toHaveBeenCalledWith();
	}
	recordState(
		'open-passes-normalized-http-or-https-url',
		pairs.map(([url, normalized]) => ({
			name: `normalizes ${url}`,
			input: { action: 'open', url },
			output: { status: 204, navigated: ['open', normalized] }
		}))
	);
});

test('Open refuses non-http schemes, credentials and unparsable addresses', async () => {
	const unsafeUrls = [
		'javascript:alert(1)',
		'file:///etc/passwd',
		'about:blank',
		'https://user:pw@example.com/',
		'https://user@example.com/',
		'not a url'
	];
	for (const url of unsafeUrls) {
		const { request, response, writeHead, end, browser, navigateFocused } = createFixture(
			JSON.stringify({ action: 'open', url })
		);
		await navigateViewer(request, response, browser);
		expect(writeHead).toHaveBeenCalledTimes(1);
		expect(writeHead).toHaveBeenCalledWith(400, refusedHeaders);
		expect(end).toHaveBeenCalledTimes(1);
		expect(end).toHaveBeenCalledWith('Not allowed.');
		expect(navigateFocused).not.toHaveBeenCalled();
	}
	recordState(
		'open-refuses-unsafe-addresses',
		unsafeUrls.map((url) => ({
			name: `refuses ${url}`,
			input: { action: 'open', url },
			output: { status: 400, body: 'Not allowed.' }
		}))
	);
});

test('Wrong content type, bad JSON, unknown or extra fields and oversize bodies get 400', async () => {
	const cases = [
		{ name: 'wrong content type', body: JSON.stringify({ action: 'back' }), type: 'text/plain' },
		{ name: 'bad JSON', body: 'not json', type: 'application/json' },
		{ name: 'unknown action', body: JSON.stringify({ action: 'close' }), type: 'application/json' },
		{
			name: 'extra field',
			body: JSON.stringify({ action: 'back', extra: 1 }),
			type: 'application/json'
		},
		{ name: 'missing url', body: JSON.stringify({ action: 'open' }), type: 'application/json' },
		{
			name: 'url over 2048 chars',
			body: JSON.stringify({ action: 'open', url: `https://example.com/${'a'.repeat(2048)}` }),
			type: 'application/json'
		},
		{ name: 'oversize body', body: 'x'.repeat(5000), type: 'application/json' }
	];
	for (const item of cases) {
		const { request, response, writeHead, end, browser, navigateFocused } = createFixture(
			item.body,
			item.type
		);
		await navigateViewer(request, response, browser);
		expect(writeHead).toHaveBeenCalledTimes(1);
		expect(writeHead).toHaveBeenCalledWith(400, refusedHeaders);
		expect(end).toHaveBeenCalledTimes(1);
		expect(end).toHaveBeenCalledWith('Not allowed.');
		expect(navigateFocused).not.toHaveBeenCalled();
	}
	recordState(
		'invalid-bodies-are-refused-with-400',
		cases.map((item) => ({
			name: `refuses ${item.name}`,
			input: { contentType: item.type, bodyLength: item.body.length },
			output: { status: 400, body: 'Not allowed.' }
		}))
	);
});

test('A failing browser call rejects and writes nothing', async () => {
	const failingNavigate = vi.fn(() => Promise.reject(new Error('cdp down')));
	const { request, response, writeHead, end, browser } = createFixture(
		JSON.stringify({ action: 'reload' }),
		'application/json',
		failingNavigate
	);
	await expect(navigateViewer(request, response, browser)).rejects.toThrow('cdp down');
	expect(writeHead).not.toHaveBeenCalled();
	expect(end).not.toHaveBeenCalled();
	recordState('browser-failure-propagates-without-a-response', [
		{
			name: 'propagates cdp down error without writing response',
			input: { action: 'reload' },
			error: 'cdp down'
		}
	]);
});
