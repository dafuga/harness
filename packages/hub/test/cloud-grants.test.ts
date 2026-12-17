import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { existsSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { POST } from '../src/routes/api/cloud-grants/[action]/+server';
import { pair, withLease } from '../../../scripts/cloud-auth';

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
	const raw = await crypto.subtle.exportKey('raw', keys.publicKey);
	const env = { DB, HARNESS_CLOUD_PHONE_KEY: Buffer.from(raw).toString('base64url') };
	async function sign(...parts: unknown[]) {
		const bytes = new TextEncoder().encode(JSON.stringify(['cloud-grants-v1', ...parts]));
		const signed = await crypto.subtle.sign(
			{ name: 'ECDSA', hash: 'SHA-256' },
			keys.privateKey,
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
	const response = await send('request', {});
	expect(response.status).toBe(201);
	expect(response.headers.get('cache-control')).toContain('no-store');
	const initial = (await response.json()) as {
		id: string;
		code: string;
		pollToken: string;
		repository: string;
		scope: string[];
		expiresAt: number;
		pairUntil: number;
	};
	const { id, code, pollToken, repository, scope, expiresAt } = initial;
	async function decision(action = 'approve', value = code) {
		const signature = await sign(action, id, value, repository, scope, expiresAt);
		return { id, code: value, repository, scope, expiresAt, signature };
	}
	const poll = () => send('status', { id, pollToken });
	return { initial, send, sign, poll, decision, sqlite };
}

test('MOCK phone checks code, signature, scope and single decision', async () => {
	const { initial, send, sign, poll, decision } = await fixture();
	const { code, id, pairUntil, expiresAt } = initial;
	expect(expiresAt - pairUntil).toBe(235 * 60000);
	expect((await send('request', { hours: 9 })).status).toBe(400);
	expect((await send('request', { hours: 8 })).status).toBe(201);
	expect((await send('request', { scope: ['merge'] })).status).toBe(400);
	const inspect = await send('inspect', { code, signature: await sign('inspect', code) });
	expect(((await inspect.json()) as { id: string }).id === id).toBe(true);
	expect((await send('status', { id, pollToken: code })).status).toBe(403);
	expect(
		(
			await send(
				'approve',
				await decision('approve', code === 'AAAA-AAAA' ? 'BBBB-BBBB' : 'AAAA-AAAA')
			)
		).status
	).toBe(403);
	const approval = await decision();
	expect((await send('deny', approval)).status).toBe(403);
	expect((await send('approve', { ...approval, scope: ['deploy'] })).status).toBe(403);
	expect((await send('approve', { ...approval, expiresAt: expiresAt + 1 })).status).toBe(403);
	expect(((await (await poll()).json()) as { status: string }).status).toBe('pending');
	expect((await send('deny', await decision('deny'))).status).toBe(200);
	expect((await send('approve', approval)).status).toBe(403);
	expect(((await (await poll()).json()) as { status: string }).status).toBe('denied');
});

test('MOCK five minute deadline rejects late approval and collection', async () => {
	const { initial, decision, send, poll } = await fixture();
	vi.spyOn(Date, 'now').mockReturnValue(initial.pairUntil);
	expect((await send('approve', await decision())).status).toBe(403);
	expect((await poll()).status).toBe(410);
});

test.each(['revoke', 'expire'])(
	'MOCK single redemption and next-call refusal on %s',
	async (mode) => {
		const { initial, send, poll, decision, sign } = await fixture();
		const approval = await decision();
		expect((await send('approve', approval)).status).toBe(200);
		expect((await send('approve', approval)).status).toBe(403);
		const responses = await Promise.all([poll(), poll()]);
		expect(responses.map((r) => r.status).sort()).toEqual([200, 403]);
		const { lease } = (await responses.find((r) => r.ok)!.json()) as {
			lease: { bearer: string; revokedAt: null; expiresAt: number };
		};
		expect(lease.revokedAt).toBeNull();
		const verify = (action: string, repository = 'dafuga/harness') =>
			send('verify', { action, repository }, lease.bearer);
		for (const action of ['tracker:read', 'tracker:update', 'pr:create'])
			expect((await verify(action)).status).toBe(200);
		for (const action of ['merge', 'vault', 'deploy', 'tracker:admin'])
			expect((await verify(action)).status).toBe(403);
		expect((await verify('pr:create', 'someone/else')).status).toBe(403);
		const { id } = initial;
		if (mode === 'expire') vi.spyOn(Date, 'now').mockReturnValue(lease.expiresAt);
		else {
			expect((await send('revoke', { id, signature: approval.signature })).status).toBe(403);
			expect((await send('revoke', { id, signature: await sign('revoke', id) })).status).toBe(200);
		}
		expect((await verify('tracker:read')).status).toBe(403);
	}
);

test('MOCK CLI receives only a temporary private lease and cleans up after nonzero exit', async () => {
	const { initial, decision, send, poll } = await fixture();
	vi.stubGlobal(
		'fetch',
		vi.fn().mockResolvedValueOnce(Response.json(initial)).mockImplementationOnce(poll)
	);
	await send('approve', await decision());
	const lease = await pair('https://mock.invalid', (code) =>
		expect(code === initial.code).toBe(true)
	);
	const folder = mkdtempSync(join(tmpdir(), 'mock-worker-'));
	const marker = join(folder, 'file');
	try {
		const script = `const fs=require('node:fs'),file=process.env.HARNESS_CLOUD_LEASE_FILE;
 fs.writeFileSync(process.argv[1],file);
 if((fs.statSync(file).mode&511)===384 && JSON.parse(fs.readFileSync(file)).bearer) process.exit(7)`;
		expect(await withLease(lease, process.execPath, ['-e', script, marker])).toBe(7);
		expect(existsSync(readFileSync(marker, 'utf8'))).toBe(false);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});

test('MOCK approved but uncollected grant cannot be redeemed after five minutes', async () => {
	const { initial, decision, send, poll } = await fixture();
	expect((await send('approve', await decision())).status).toBe(200);
	vi.spyOn(Date, 'now').mockReturnValue(initial.pairUntil);
	expect((await poll()).status).toBe(410);
});
