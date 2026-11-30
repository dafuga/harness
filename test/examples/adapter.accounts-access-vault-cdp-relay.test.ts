import { once } from 'node:events';
import { existsSync, statSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { dirname, join } from 'node:path';
import { PassThrough } from 'node:stream';
import { setImmediate } from 'node:timers';
import { test, vi } from 'vitest';
import WebSocket from 'ws';
import { VaultCdpRelayAdapter } from '../../src/adapters/accounts-access/VaultCdpRelayAdapter';
import { VaultCdpPipe } from '../../src/adapters/accounts-access/vault-cdp-relay-adapter/VaultCdpPipe';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { recordExampleCases } from '../support/recordExampleCases';
import { withTempDir } from '../support/temporary';
import { expect } from '../verificationExpect';

const unitId = 'adapter.accounts-access-vault-cdp-relay';
const uid = process.getuid?.() ?? 0;
const tok = 'T'.repeat(43);
const json = JSON.stringify;
const feed = (s: PassThrough, frame: string) =>
	new Promise<void>((r) => (s.write(`${frame}\0`), setImmediate(r)));
const makePipe = () => {
	const toBrowser = new PassThrough();
	const fromBrowser = new PassThrough();
	const pipe = new VaultCdpPipe({ writable: toBrowser, readable: fromBrowser });
	return { toBrowser, fromBrowser, pipe };
};
const makeRelay = (path: string, sessionUid = uid, admitted?: string) => {
	const streams = makePipe();
	const keeper = {
		relaySocketPath: vi.fn(() => path),
		relaySessionUid: vi.fn(() => sessionUid),
		admit: vi.fn((_l: string, _u: number, t: string) => ({ allowed: !admitted || t === admitted })),
		relayEvent: vi.fn(() => true)
	};
	const cfg = { keeper, lease: 'lease1', peerUid: () => uid, pipe: streams.pipe } as never;
	return { ...streams, keeper, adapter: new VaultCdpRelayAdapter(cfg) };
};
type Relay = ReturnType<typeof makeRelay> & { path: string; endpoint: string };
function note(state: string, input: unknown, output?: unknown, error?: string) {
	const symbol = state.startsWith('pipe-') ? 'VaultCdpPipe' : 'VaultCdpRelayAdapter';
	const entry = error ? { name: state, input, error } : { name: state, input, output };
	recordExampleCases({ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` }, [
		entry
	]);
}
async function rejectCode(url: string, headers: Record<string, string>) {
	const client = new WebSocket(url, { headers });
	const [, res] = (await once(client, 'unexpected-response')) as [unknown, IncomingMessage];
	res.resume();
	return res.statusCode;
}
async function withRelay(use: (relay: Relay) => Promise<void>) {
	await withTempDir('cdp-', async (dir) => {
		const path = join(dir, 'run', 'lease1', 'cdp.sock');
		const relay = makeRelay(path, uid, tok);
		await relay.adapter.listen();
		try {
			await use({ ...relay, path, endpoint: `ws+unix://${path}:/devtools/browser` });
		} finally {
			await relay.adapter.close();
		}
	});
}

test('The relay constructor refuses a socket path over 103 bytes', () => {
	const { pipe } = makePipe();
	const keeper = {
		relaySocketPath: vi.fn(() => '/' + 'a'.repeat(110)),
		relaySessionUid: vi.fn(),
		admit: vi.fn(),
		relayEvent: vi.fn()
	};
	const create = () =>
		new VaultCdpRelayAdapter({ keeper, lease: 'l1', peerUid: () => 1, pipe } as never);
	const msg = 'Vault CDP socket path is too long.';
	expect(create).toThrow(ExpectedCliError);
	expect(create).toThrow(msg);
	expect(keeper.relaySocketPath).toHaveBeenCalledWith('l1');
	note('relay-refuses-overlong-socket-path', { lease: 'l1', pathLength: 111 }, undefined, msg);
});

test('listen refuses a different requester unless the runtime directory is 0711 and owned by the executor', async () => {
	await withTempDir('cdp-relay-', async (dir) => {
		const path = join(dir, 'run', 'lease1', 'cdp.sock');
		const { adapter } = makeRelay(path, uid + 1);
		const msg = 'CDP relay needs a searchable runtime directory (0711) owned by the executor.';
		await expect(adapter.listen()).rejects.toThrow(msg);
		expect(existsSync(dirname(path))).toBe(false);
		await expect(adapter.close()).resolves.toBeUndefined();
		note('relay-listen-needs-searchable-dir-for-other-user', { lease: 'lease1' }, undefined, msg);
	});
});

test('listen exposes a 0600 socket in a 0700 lease directory and close removes the directory', async () => {
	await withTempDir('cdp-', async (dir) => {
		const path = join(dir, 'run', 'lease1', 'cdp.sock');
		const { adapter } = makeRelay(path);
		await adapter.listen();
		const dirMode = statSync(dirname(path)).mode & 0o777;
		const sockMode = statSync(path).mode & 0o777;
		expect([dirMode, sockMode]).toEqual([0o700, 0o600]);
		const closing = adapter.close();
		expect(adapter.close()).toBe(closing);
		await closing;
		expect([existsSync(path), existsSync(dirname(path))]).toEqual([false, false]);
		note(
			'relay-listen-creates-private-socket-and-close-cleans-up',
			{ lease: 'lease1' },
			{ dirMode, sockMode }
		);
	});
});

test('The relay answers 403 to an upgrade with no or a malformed bearer token, a wrong path or a denied peer', async () => {
	await withRelay(async ({ path, endpoint, keeper }) => {
		const malformed = await rejectCode(endpoint, { Authorization: 'Bearer copied' });
		const missing = await rejectCode(endpoint, {});
		const wrong = await rejectCode(`ws+unix://${path}:/wrong`, { Authorization: `Bearer ${tok}` });
		expect(keeper.admit).toHaveBeenCalledTimes(0);
		const denied = await rejectCode(endpoint, { Authorization: `Bearer ${'X'.repeat(43)}` });
		const statuses = [malformed, missing, wrong, denied];
		expect(statuses).toEqual([403, 403, 403, 403]);
		expect(keeper.admit).toHaveBeenCalledWith('lease1', uid, 'X'.repeat(43));
		note('relay-rejects-upgrades-without-valid-token', { lease: 'lease1' }, { statuses });
	});
});

test('An admitted websocket client sends CDP requests to the pipe and receives remapped replies; a second client is refused', async () => {
	await withRelay(async ({ endpoint, keeper, toBrowser, fromBrowser }) => {
		const headers = { Authorization: `Bearer ${tok}` };
		const client = new WebSocket(endpoint, { headers });
		await once(client, 'open');
		expect(keeper.relayEvent).toHaveBeenCalledWith('lease1', 'connect');
		const outgoing = once(toBrowser, 'data');
		client.send(json({ id: 23, method: 'Browser.getVersion' }));
		const req = JSON.parse(String((await outgoing)[0]).slice(0, -1)) as { id: number };
		expect(req).toEqual({ id: 1, method: 'Browser.getVersion' });
		const incoming = once(client, 'message');
		fromBrowser.write(`${json({ id: req.id, result: { product: 'Synthetic' } })}\0`);
		const reply = JSON.parse(String((await incoming)[0])) as unknown;
		expect(reply).toEqual({ id: 23, result: { product: 'Synthetic' } });
		const second = await rejectCode(endpoint, headers);
		expect(second).toBe(403);
		const closed = once(client, 'close');
		client.send(Buffer.from('x'));
		await closed;
		note(
			'relay-forwards-frames-both-ways-and-allows-one-client',
			{ id: 23 },
			{ req, reply, second }
		);
	});
});

test('VaultCdpPipe renumbers outgoing ids, restores them on replies and ignores replies it did not request', async () => {
	const { toBrowser, fromBrowser, pipe } = makePipe();
	const reader = { message: vi.fn(), close: vi.fn() };
	pipe.listen(reader);
	const outgoing = once(toBrowser, 'data');
	expect(pipe.send(json({ id: 9, method: 'A.b' }))).toBe(true);
	expect(String((await outgoing)[0])).toBe(`${json({ id: 1, method: 'A.b' })}\0`);
	await feed(fromBrowser, '{"id":1,"result":{"ok":true}}');
	expect(reader.message).toHaveBeenCalledWith(json({ id: 9, result: { ok: true } }));
	await feed(fromBrowser, '{"id":77,"result":{}}');
	expect(reader.message).toHaveBeenCalledTimes(1);
	note('pipe-renumbers-and-drops-unknown-replies', { id: 9 }, { forwarded: 1 });
});

test('VaultCdpPipe.send returns false for invalid requests or when no reader is attached', () => {
	const { toBrowser, pipe } = makePipe();
	expect(pipe.send(json({ id: 1, method: 'A.b' }))).toBe(false);
	pipe.listen({ message: vi.fn(), close: vi.fn() });
	const bad = [
		'not json',
		'[]',
		json({ method: 'A.b' }),
		json({ id: 1.5, method: 'A.b' }),
		json({ id: 1 })
	];
	expect(bad.map((text) => pipe.send(text))).toEqual([false, false, false, false, false]);
	expect(toBrowser.readableLength).toBe(0);
	const dup = () => pipe.listen({ message: vi.fn(), close: vi.fn() });
	expect(dup).toThrow(ExpectedCliError);
	expect(dup).toThrow('The Vault CDP pipe is unavailable.');
	note('pipe-rejects-invalid-requests-and-unattached-sends', { bad: bad.length }, { written: 0 });
});

test('VaultCdpPipe only forwards events for known sessions and closes the reader on a malformed frame', async () => {
	const { fromBrowser, pipe } = makePipe();
	const reader = { message: vi.fn(), close: vi.fn() };
	pipe.listen(reader);
	const ev = json({ method: 'Network.x', sessionId: 's1' });
	const att = json({ method: 'Target.attachedToTarget', params: { sessionId: 's1' } });
	const det = json({ method: 'Target.detachedFromTarget', params: { sessionId: 's1' } });
	await feed(fromBrowser, ev);
	expect(reader.message).toHaveBeenCalledTimes(0);
	await feed(fromBrowser, att);
	expect(reader.message).toHaveBeenCalledWith(att);
	await feed(fromBrowser, ev);
	expect(reader.message).toHaveBeenCalledWith(ev);
	await feed(fromBrowser, det);
	await feed(fromBrowser, ev);
	expect(reader.message).toHaveBeenCalledTimes(3);
	await feed(fromBrowser, 'garbage');
	expect(reader.close).toHaveBeenCalledTimes(1);
	expect(pipe.send(json({ id: 1, method: 'A.b' }))).toBe(false);
	note(
		'pipe-filters-session-events-and-closes-on-bad-frame',
		{ sessionId: 's1' },
		{ forwarded: 3 }
	);
});
