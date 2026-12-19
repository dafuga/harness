import { fixture } from './cloudGrantFixture';
import {
	loadTrackerNodeConfig,
	verifyTrackerLegacyFence
} from '../../../src/services/projects-sessions/tracker-node-service/trackerNodeConfig';
import { realpathSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { pair, configure } from '../../../scripts/cloud-auth/client';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

test('MOCK signed phone approval, one sealed redemption, native config, Worker expiry and revocation', async () => {
	const { send, sign, list, resolve, sync, sqlite } = await fixture();
	let code = '',
		id = '';
	vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
		expect(init.redirect).toBe('error');
		expect(new URL(url).hostname).toBe('dafuga-harness.pages.dev');
		const body = JSON.parse(String(init.body));
		if (url.endsWith('/request')) return send('request', body);
		expect((await list())[0].code).toBe(code);
		expect((await send('status', body)).status).toBe(200);
		id = await resolve('approve');
		const result = await send('status', body);
		expect((await send('status', body)).status).toBe(403);
		return result;
	});
	const lease = await pair((value) => {
		code = value;
	});
	expect(code).toMatch(/^\d{6}$/);
	expect((await list())[0].status).toBe('approved');
	expect(await sync('invalid')).toBe(401);
	expect(await sync(lease.secret)).toBe(200);
	const directory = realpathSync(mkdtempSync(join(tmpdir(), 'mock-grant-')));
	try {
		const config = loadTrackerNodeConfig(configure(directory, lease));
		expect(config).toMatchObject({
			node: 'claude-cloud',
			role: 'spoke',
			hostEffects: { mode: 'held' },
			upstream: { nodeScoped: true }
		});
		expect(verifyTrackerLegacyFence(config)).toBe('cloud-grant');
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
	vi.useFakeTimers();
	vi.setSystemTime(lease.expiresAt);
	expect(await sync(lease.secret)).toBe(401);
	vi.useRealTimers();
	expect((await send('revoke', { id, signature: await sign('revoke', id) })).status).toBe(200);
	expect(await sync(lease.secret)).toBe(401);
	expect(await list()).toEqual([]);
	sqlite.close();
});

test('MOCK rejects malformed keys, unsigned listing, stale proofs and denied requests', async () => {
	const { send, sign, resolve, sqlite } = await fixture();
	expect((await send('request', { publicKey: 'bad' })).status).toBe(400);
	expect((await send('list', { timestamp: Date.now() })).status).toBe(403);
	const timestamp = Date.now() - 70000;
	expect((await send('list', { timestamp, signature: await sign('list', timestamp) })).status).toBe(
		403
	);
	vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
		const body = JSON.parse(String(init.body));
		if (url.endsWith('/request')) return send('request', body);
		await resolve('deny');
		return send('status', body);
	});
	await expect(pair(() => {})).rejects.toThrow('Pairing ended');
	sqlite.close();
});

test('TEST enrollment and sync stay on the isolated Worker', async () => {
	const origin = 'https://harness-tracker-hub-duet-test.danielfugere28.workers.dev';
	const { send, resolve, sqlite } = await fixture();
	vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
		expect(new URL(url).origin).toBe(origin);
		const body = JSON.parse(String(init.body));
		if (url.endsWith('/request')) return send('request', body);
		await resolve('approve');
		return send('status', body);
	});
	const lease = await pair(() => {}, true);
	const directory = realpathSync(mkdtempSync(join(tmpdir(), 'test-grant-')));
	try {
		expect(loadTrackerNodeConfig(configure(directory, lease, true))).toMatchObject({
			upstream: { url: origin }
		});
	} finally {
		rmSync(directory, { recursive: true, force: true });
		sqlite.close();
	}
});
