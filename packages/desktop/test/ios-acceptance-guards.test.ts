import {
	closeSync,
	constants,
	mkdtempSync,
	openSync,
	rmSync,
	unlinkSync,
	writeSync
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi, afterEach } from 'vitest';
import {
	localOrigin,
	redacted,
	previewApproval,
	managedPreview,
	approveInPreview,
	packet
} from '../scripts/ios-acceptance-guards';
import { AcceptanceRecord } from '../scripts/ios-acceptance-record';

test('the run talks only to plain http on this machine, by number and with a port', () => {
	expect(localOrigin('http://127.0.0.1:8892')).toBe(true);
	for (const origin of [
		'https://127.0.0.1:8892',
		'http://localhost:8892',
		'http://127.0.0.1',
		'http://127.0.0.1:8892/status',
		'http://127.0.0.1.example.org:8892',
		'http://user@127.0.0.1:8892',
		'http://192.168.1.20:8892',
		'https://relay.example.org'
	])
		expect(localOrigin(origin)).toBe(false);
});

test('a one-time code is hidden with and without its separators, wherever it appears', () => {
	const hidden = redacted('typed ABCD-EFGH, sent ABCDEFGH, kept abcd', ['ABCD-EFGH']);
	expect(hidden).toBe('typed [hidden], sent [hidden], kept abcd');
	expect(redacted('nothing to hide', [])).toBe('nothing to hide');
	expect(redacted('a short one stays: ab', ['ab'])).toBe('a short one stays: ab');
});

test('the record counts every assertion and never prints or keeps a code it was told', () => {
	const printed: string[] = [];
	const record = new AcceptanceRecord((line) => printed.push(line));
	record.begin('Pairing');
	record.hide('WXYZ-2345');
	record.check(true, 'the code WXYZ-2345 was entered');
	record.check(0, 'nothing reached the relay');
	record.stopped(new Error('"Connected" did not appear; last seen: WXYZ2345\nstack'));
	expect([record.passed, record.failed]).toEqual([1, 2]);
	expect(record.checks.map((check) => check.phase)).toEqual(['Pairing', 'Pairing', 'Pairing']);
	const everything = JSON.stringify(record.checks) + printed.join('\n');
	expect(everything).not.toMatch(/WXYZ-?2345/);
	expect(everything).not.toContain('stack');
	expect(printed).toContain('FAIL nothing reached the relay');
});

const origin = 'https://proof-0zrebk.dafuga-harness.pages.dev';
const run = '71c71c76-4129-4d02-bf15-b7a6499a2d84';
const request = {
	handoffId: 'a'.repeat(43),
	userCode: 'QRST-2345',
	expiresAt: new Date(Date.now() + 120000).toISOString()
};
afterEach(() => vi.unstubAllGlobals());

test('only the exact managed booted simulator on the primary is eligible', () => {
	const device = { name: 'Harness run ' + run, state: 'Booted', udid: run };
	const allowed = (node: string, id: string, candidate = device) =>
		managedPreview(node, id, run, [candidate]);
	expect(allowed('daniel-primary-mbp', run)).toBe(true);
	expect(allowed('harbor-mbp-2', run)).toBe(false);
	expect(allowed('daniel-primary-mbp', '../' + run)).toBe(false);
	for (const change of [{ state: 'Shutdown' }, { name: 'personal' }, { udid: 'other' }])
		expect(allowed('daniel-primary-mbp', run, { ...device, ...change })).toBe(false);
});

function browser(status = 200, resource = 'projects', state = 'pending') {
	vi.stubGlobal('location', { origin });
	const send = vi.fn(async (url: string, options: RequestInit) => {
		expect(options.redirect).toBe('error');
		expect(options.credentials).toBe('same-origin');
		if (url === origin + '/api/quota') return Response.json({}, { status });
		if (url === origin + '/api/auth/native/poll') return Response.json({ resource, status: state });
		if (url === origin + '/api/auth/native/approve')
			return Response.json({ resource, approved: true });
		throw new Error('unexpected request');
	});
	vi.stubGlobal('fetch', send);
	return send;
}

test('the browser approves only the supplied fresh projects request once', async () => {
	const send = browser();
	expect(await previewApproval(request)).toBe(true);
	expect(send).toHaveBeenCalledTimes(3);
	expect(JSON.parse(String(send.mock.calls[2][1].body))).toEqual({
		handoffId: request.handoffId,
		userCode: request.userCode
	});
});

test('wrong origin, malformed or expired input cannot even probe', async () => {
	const send = browser();
	for (const change of [
		{ userCode: 'bad' },
		{ handoffId: '../' },
		{ expiresAt: 'bad' },
		{ expiresAt: new Date(0).toISOString() }
	])
		expect(await previewApproval({ ...request, ...change })).toBe(false);
	vi.stubGlobal('location', { origin: origin + '.example.org' });
	expect(await previewApproval(request)).toBe(false);
	expect(send).not.toHaveBeenCalled();
});

test('no approval on missing owner, other scope, replay or redirect', async () => {
	for (const send of [
		() => browser(404),
		() => browser(200, 'other'),
		() => browser(200, 'projects', 'approved'),
		() => browser(302)
	]) {
		const mock = send();
		expect(await previewApproval(request)).toBe(false);
		expect(mock.mock.calls.some(([url]) => url.endsWith('/approve'))).toBe(false);
	}
});

test.skipIf(process.platform !== 'darwin')(
	'the unlinked FIFO carries only the synthetic request and completion',
	async () => {
		const dir = mkdtempSync(join(tmpdir(), 'preview-fifo-'));
		const path = join(dir, 'request');
		const fds: number[] = [];
		try {
			execFileSync('/usr/bin/mkfifo', ['-m', '600', path]);
			fds.push(openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW));
			fds.push(openSync(path, constants.O_WRONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW));
			unlinkSync(path);
			for (const message of [{ ...request, pid: 42 }, { signedIn: true }]) {
				writeSync(fds[1], JSON.stringify(message));
				expect(await packet(fds[0])).toEqual(message);
			}
		} finally {
			for (const fd of fds) closeSync(fd);
			rmSync(dir, { recursive: true, force: true });
		}
	}
);

test('the managed tab receives no request on a foreign origin and closes its socket', async () => {
	const target = 'B'.repeat(32);
	const close = vi.fn();
	const messages: string[] = [];
	let url = 'https://example.org/';
	class FakeSocket {
		static OPEN = 1;
		readyState = 1;
		close = close;
		onmessage?: (event: { data: string }) => void;
		constructor(endpoint: string) {
			expect(endpoint).toBe('ws://127.0.0.1:9333/devtools/page/' + target);
		}
		send(raw: string) {
			const { id, method, params } = JSON.parse(raw);
			messages.push(method);
			let result: object = { frameTree: { frame: { id: 'frame', url } } };
			if (method === 'Page.createIsolatedWorld') result = { executionContextId: 5 };
			if (method === 'Runtime.callFunctionOn') {
				expect(params.executionContextId).toBe(5);
				expect(params.arguments).toEqual([{ value: request }]);
				result = { result: { value: true } };
			}
			this.onmessage?.({ data: JSON.stringify({ id, result }) });
		}
	}
	vi.stubGlobal('WebSocket', FakeSocket);
	expect(await approveInPreview('../', request)).toBe(false);
	expect(await approveInPreview(target, request)).toBe(false);
	expect(messages).toEqual(['Page.getFrameTree']);
	url = origin + '/';
	expect(await approveInPreview(target, request)).toBe(true);
	expect(messages.slice(1)).toEqual([
		'Page.getFrameTree',
		'Page.createIsolatedWorld',
		'Runtime.callFunctionOn'
	]);
	expect(close).toHaveBeenCalledTimes(2);
});
