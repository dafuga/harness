import type { ServerResponse } from 'node:http';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import type { ViewerAdmission } from '../../src/services/execution-runtimes/ContainerViewerGateService.types';
import {
	refuse,
	retryViewerNavigation,
	sendPairingPage,
	sendViewerControls,
	sendViewerPairing
} from '../../src/services/execution-runtimes/container-viewer-gate-service/viewerPages';

const unitId = 'service.execution-runtimes-container-viewer-gate-service-viewer-pages';
const token = 'T'.repeat(43);
const sharedHeaders = {
	'cache-control': 'no-store',
	'content-type': 'text/html; charset=utf-8',
	'referrer-policy': 'no-referrer',
	'x-content-type-options': 'nosniff',
	'x-frame-options': 'DENY'
};
const plainHeaders = { 'cache-control': 'no-store', 'content-type': 'text/plain' };
const vaultText =
	'<p>In Harness Vault Settings, select the paired computer and choose Pair browser viewer.</p>';
const cspPattern =
	/^default-src 'none'; frame-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; script-src 'nonce-([A-Za-z0-9+/]{24})'; style-src 'nonce-\1'$/;

const trace = (state: string, output: unknown, symbol = 'sendViewerPairing') =>
	recordExampleCases({ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` }, [
		{ name: state.replace(/-/g, ' ').slice(0, 60), input: {}, output }
	]);

const hasAll = (text: string, parts: string[]) => parts.forEach((p) => expect(text).toContain(p));

function makeResponse() {
	const writeHead = vi.fn();
	const end = vi.fn();
	const body = () => String(end.mock.calls[0][0]);
	const headers = () => writeHead.mock.calls[0][1] as Record<string, string>;
	const expectOk = (extra?: Record<string, string>) => {
		expect(writeHead).toHaveBeenCalledTimes(1);
		expect(writeHead).toHaveBeenCalledWith(
			200,
			extra ? { ...sharedHeaders, ...extra } : sharedHeaders
		);
	};
	const res = { writeHead, end } as unknown as ServerResponse;
	return { res, writeHead, end, body, headers, expectOk };
}

function makeAdmission(extra: Partial<Pick<ViewerAdmission, 'expiresAt' | 'pairing'>> = {}) {
	const request = vi.fn(() => ({ token, code: 'ABCD-1234' }));
	const devices = { request } as unknown as ViewerAdmission['devices'];
	return { request, admission: { devices, origin: 'http://viewer.example.test', ...extra } };
}

function expectRefused(r: ReturnType<typeof makeResponse>, status: number, text: string) {
	expect(r.writeHead).toHaveBeenCalledTimes(1);
	expect(r.writeHead).toHaveBeenCalledWith(status, plainHeaders);
	expect(r.end).toHaveBeenCalledTimes(1);
	expect(r.end).toHaveBeenCalledWith(text);
}

test('retryViewerNavigation sends a 200 page that refreshes to / immediately', () => {
	const r = makeResponse();
	retryViewerNavigation(r.res);
	r.expectOk();
	expect(r.end).toHaveBeenCalledTimes(1);
	expect(r.body().startsWith('<!doctype html>')).toBe(true);
	hasAll(r.body(), [
		'<meta http-equiv="refresh" content="0;url=/">',
		'<a href="/">Open viewer</a>',
		'<title>Open viewer</title>'
	]);
	trace('retry-page-restarts-navigation-from-viewer-origin', 200, 'retryViewerNavigation');
});

test('sendPairingPage renders the code and the send-to-Harness instructions with no cookie', () => {
	const r = makeResponse();
	sendPairingPage(r.res, 'ABCD-1234');
	r.expectOk();
	expect(r.headers()).not.toHaveProperty('set-cookie');
	hasAll(r.body(), [
		'<title>Approve this device</title>',
		'<meta http-equiv="refresh" content="5">',
		'<h1 style="font-size:20px">Approve this device</h1>',
		'<p style="font-size:44px;letter-spacing:6px;font-variant-numeric:tabular-nums">ABCD-1234</p>',
		'<p>Send this code to Harness. This page opens the browser once the code is approved.</p>'
	]);
	trace('pairing-page-shows-the-code-and-default-instructions', 200, 'sendPairingPage');
});

test('With vault pairing the instructions point at Harness Vault Settings, and a cookie is set when given', () => {
	const r = makeResponse();
	sendPairingPage(r.res, 'ABCD-1234', 'harness_viewer=abc; Path=/', 'vault');
	r.expectOk({ 'set-cookie': 'harness_viewer=abc; Path=/' });
	expect(r.body()).toContain(vaultText);
	expect(r.body()).not.toContain('Send this code to Harness');
	trace('pairing-page-vault-instructions-and-cookie', 200, 'sendPairingPage');
});

test('A cross-site top-level navigation gets the retry page; any other cross-site request is refused with 403', () => {
	const { request, admission } = makeAdmission();
	const access = { status: 'unknown' as const };
	const doc = makeResponse();
	const docHeaders = { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'document' };
	sendViewerPairing(doc.res, docHeaders, admission, access);
	doc.expectOk();
	expect(doc.body()).toContain('content="0;url=/"');
	const denied = [
		{ 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'iframe' },
		{ 'sec-fetch-site': 'cross-site' }
	];
	for (const req of denied) {
		const refused = makeResponse();
		sendViewerPairing(refused.res, req, admission, access);
		expectRefused(refused, 403, 'Not allowed.');
	}
	expect(request).not.toHaveBeenCalled();
	trace('cross-site-document-navigation-is-retried-from-the-viewer-origin', {
		doc: 200,
		other: 403
	});
});

test('A device that already has a pending code is shown that code and nothing is requested or set', () => {
	const { request, admission } = makeAdmission();
	const access = { status: 'pending' as const, code: 'PEND-0001' };
	for (const req of [{}, { 'sec-fetch-site': 'same-origin' }, { 'sec-fetch-site': 'none' }]) {
		const r = makeResponse();
		sendViewerPairing(r.res, req, admission, access);
		r.expectOk();
		hasAll(r.body(), ['PEND-0001', 'Send this code to Harness.']);
	}
	const vault = makeResponse();
	sendViewerPairing(vault.res, {}, { ...admission, pairing: 'vault' }, access);
	vault.expectOk();
	expect(vault.body()).toContain('In Harness Vault Settings');
	expect(request).not.toHaveBeenCalled();
	trace('pending-device-sees-its-existing-code-without-a-new-cookie', 200);
});

test('An unknown device on a non-remote admission requests a pairing code and gets a one-year HttpOnly cookie', () => {
	const { request, admission } = makeAdmission();
	const r = makeResponse();
	const cookie = `harness_viewer=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000`;
	sendViewerPairing(r.res, {}, admission, { status: 'unknown' });
	expect(request.mock.calls).toEqual([[undefined]]);
	r.expectOk({ 'set-cookie': cookie });
	expect(cookie).not.toContain('; Secure');
	expect(r.body()).toContain('ABCD-1234');
	trace('unknown-device-on-a-local-origin-gets-a-year-long-plain-cookie', cookie);
});

test('With an admission expiry the cookie is __Host- prefixed, Secure and lasts 15 minutes', () => {
	const { request, admission } = makeAdmission({ expiresAt: Date.now() + 60_000 });
	const r = makeResponse();
	const cookie = `__Host-harness_viewer=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=900; Secure`;
	sendViewerPairing(r.res, {}, admission, { status: 'unknown' });
	expect(request.mock.calls).toEqual([[undefined]]);
	r.expectOk({ 'set-cookie': cookie });
	trace('unknown-device-on-the-remote-origin-gets-a-short-secure-host-cookie', cookie);
});

test('A vault-paired admission asks the device repository for an exclusive code and shows the vault instructions', () => {
	const { request, admission } = makeAdmission({ pairing: 'vault' });
	const r = makeResponse();
	sendViewerPairing(r.res, {}, admission, { status: 'unknown' });
	expect(request.mock.calls).toEqual([['exclusive']]);
	hasAll(r.body(), ['ABCD-1234', vaultText]);
	const cookie = r.headers()['set-cookie'];
	expect(cookie.startsWith(`harness_viewer=${token}`)).toBe(true);
	expect(cookie.endsWith('Max-Age=31536000')).toBe(true);
	trace('vault-pairing-requests-an-exclusive-code', cookie);
});

test('sendViewerControls sends the viewer shell with a per-response nonce in the CSP, style and script tags', () => {
	const first = makeResponse();
	sendViewerControls(first.res);
	expect(first.writeHead).toHaveBeenCalledTimes(1);
	expect(first.writeHead.mock.calls[0][0]).toBe(200);
	expect(first.headers()).toMatchObject(sharedHeaders);
	const match1 = cspPattern.exec(first.headers()['content-security-policy']);
	expect(match1).not.toBeNull();
	const nonce1 = match1![1];
	hasAll(first.body(), [
		`<style nonce="${nonce1}">`,
		`<script nonce="${nonce1}">`,
		'<title>Browser viewer</title>',
		'<iframe title="Remote Chromium" src="/vnc.html?autoconnect=true&amp;reconnect=true&amp;resize=scale&amp;path=websockify"></iframe>',
		...['back', 'forward', 'reload', 'home'].map((v) => `value="${v}"`)
	]);
	const second = makeResponse();
	sendViewerControls(second.res);
	expect(cspPattern.exec(second.headers()['content-security-policy'])![1]).not.toBe(nonce1);
	trace('viewer-controls-page-uses-a-fresh-nonce-and-strict-csp', 200, 'sendViewerControls');
});

test("refuse answers 404 with 'Not found.' and every other status with 'Not allowed.'", () => {
	const cases = [
		[404, 'Not found.'],
		[403, 'Not allowed.'],
		[401, 'Not allowed.']
	] as const;
	for (const [status, text] of cases) {
		const r = makeResponse();
		refuse(r.res, status);
		expectRefused(r, status, text);
	}
	trace('refuse-sends-a-plain-text-refusal', { 404: 'Not found.', 403: 'Not allowed.' }, 'refuse');
});
