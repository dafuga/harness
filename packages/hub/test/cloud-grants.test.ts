import { forwardVerified } from '../../tracker-hub/src/lib/projects-sessions/protocol/hubGate';
import { TrackerSyncAuth } from '../../tracker-hub/src/lib/projects-sessions/auth/trackerSyncAuth';
import {
	loadTrackerNodeConfig,
	verifyTrackerLegacyFence
} from '../../../src/services/projects-sessions/tracker-node-service/trackerNodeConfig';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { realpathSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { POST } from '../src/routes/api/cloud-grants/[action]/+server';
import { pair, configure } from '../../../scripts/cloud-auth/client';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

function database() {
	const sqlite = new DatabaseSync(':memory:');
	sqlite.exec(
		readFileSync(new URL('../db/migrations/0011-cloud-grants.sql', import.meta.url), 'utf8')
	);
	const DB = {
		prepare: (sql: string) => ({
			bind: (...args: SQLInputValue[]) => ({
				first: async () => sqlite.prepare(sql).get(...args) ?? null,
				all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
				run: async () => sqlite.prepare(sql).run(...args)
			})
		})
	};
	return { DB, sqlite };
}
async function fixture() {
	const { DB, sqlite } = database();
	const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
		'sign',
		'verify'
	]);
	const device = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
		'sign',
		'verify'
	]);
	const raw = await crypto.subtle.exportKey('raw', keys.publicKey);
	const env = {
		CLOUD_GRANTS: DB,
		CLOUD_GRANT_SEED: 'fixture'.repeat(8),
		HARNESS_CLOUD_DEVICE_KEY: Buffer.from(
			await crypto.subtle.exportKey('raw', device.publicKey)
		).toString('base64url'),
		HARNESS_CLOUD_PHONE_KEY: Buffer.from(raw).toString('base64url')
	};
	async function sign(...parts: unknown[]) {
		const bytes = new TextEncoder().encode(JSON.stringify(['cloud-grants-v1', ...parts]));
		const signed = await crypto.subtle.sign(
			{ name: 'ECDSA', hash: 'SHA-256' },
			parts[0] === 'list' ? device.privateKey : keys.privateKey,
			bytes
		);
		return Buffer.from(signed).toString('base64url');
	}
	function send(action: string, body: unknown, bearer = '') {
		const request = new Request('https://mock.invalid/api/cloud-grants/' + action, {
			method: 'POST',
			body: JSON.stringify(body),
			headers: { authorization: 'Bearer ' + bearer }
		});
		return POST({ request, platform: { env }, params: { action } } as unknown as Parameters<
			typeof POST
		>[0]);
	}
	return {
		send,
		sign,
		...decisions(send, sign),
		sync: (secret: string) => syncGrant(env, secret),
		sqlite
	};
}
function decisions(
	send: (action: string, body: unknown) => Promise<Response>,
	sign: (...parts: unknown[]) => Promise<string>
) {
	async function list() {
		const timestamp = Date.now();
		const result = await send('list', { timestamp, signature: await sign('list', timestamp) });
		expect(result.status).toBe(200);
		return (
			(await result.json()) as {
				requests: Array<{ id: string; code: string; expiresAt: number; status: string }>;
			}
		).requests;
	}
	async function resolve(action: string) {
		const [row] = await list();
		const { id, code, expiresAt } = row;
		const signature = await sign(action, id, code, expiresAt);
		expect((await send(action, { id, code, expiresAt: expiresAt + 1, signature })).status).toBe(
			403
		);
		expect((await send(action, { id, code, expiresAt, signature })).status).toBe(200);
		expect((await send(action, { id, code, expiresAt, signature })).status).toBe(403);
		return id;
	}
	return { list, resolve };
}
async function syncGrant(config: unknown, secret: string) {
	const pathAndQuery = '/sync/pull?since=0';
	const authorization = await new TrackerSyncAuth(secret).authorizationHeader({
		method: 'GET',
		pathAndQuery
	});
	const request = new Request('https://mock.invalid' + pathAndQuery, {
		headers: { authorization, 'x-tracker-node': 'claude-cloud' }
	});

	const result = await forwardVerified(
		request,
		config as unknown as Parameters<typeof forwardVerified>[1],
		() =>
			({ fetch: async () => new Response('ok') }) as unknown as ReturnType<
				Parameters<typeof forwardVerified>[2]
			>
	);
	return result.status;
}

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
