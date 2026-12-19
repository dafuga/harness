import { forwardVerified } from '../../tracker-hub/src/lib/projects-sessions/protocol/hubGate';
import { TrackerSyncAuth } from '../../tracker-hub/src/lib/projects-sessions/auth/trackerSyncAuth';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { POST } from '../src/routes/api/cloud-grants/[action]/+server';
function database(receipt: (row: unknown) => unknown) {
	const sqlite = new DatabaseSync(':memory:');
	sqlite.exec(
		readFileSync(new URL('../db/migrations/0011-cloud-grants.sql', import.meta.url), 'utf8')
	);
	const DB = {
		prepare: (sql: string) => ({
			bind: (...args: SQLInputValue[]) => ({
				first: async () => {
					const row = sqlite.prepare(sql).get(...args) ?? null;
					return sql.includes('UPDATE OR IGNORE') ? receipt(row) : row;
				},
				all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
				run: async () => sqlite.prepare(sql).run(...args)
			})
		})
	};
	return { DB, sqlite };
}
export async function fixture(receipt = (row: unknown) => row) {
	const { DB, sqlite } = database(receipt);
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
