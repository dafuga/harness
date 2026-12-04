import { readFile } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { EnrollmentCodeStoreAdapter } from '../../../src/adapters/networking-security/EnrollmentCodeStoreAdapter';
import { EnrollmentCodeService } from '../../../src/services/networking-security/EnrollmentCodeService';

let worker: Miniflare;
let db: D1Database;

beforeAll(async () => {
	worker = new Miniflare({
		host: '127.0.0.1',
		workers: [
			{
				config: {
					name: 'enrollment-authority-test',
					compatibilityDate: '2026-10-06',
					manifest: {
						mainModule: 'index.js',
						modules: {
							'index.js': {
								type: 'esm',
								contents: 'export default { fetch: () => new Response(null, { status: 404 }) };'
							}
						}
					},
					env: { ISSUER_DB: { type: 'd1', name: 'enrollment-authority-test' } }
				}
			}
		]
	});
	db = (await worker.getD1Database(
		'ISSUER_DB',
		'enrollment-authority-test'
	)) as unknown as D1Database;
	const schema = await readFile(
		new URL('../../../src/adapters/networking-security/enrollment-code-store.sql', import.meta.url),
		'utf8'
	);
	await db.prepare(schema).run();
}, 30_000);

afterAll(async () => {
	await worker?.dispose();
});

function fixture(requestId: string) {
	let now = 1_000;
	const service = new EnrollmentCodeService({
		store: new EnrollmentCodeStoreAdapter({ db }),
		verifierSecret: 'synthetic identity-authority HMAC input',
		now: () => now
	});
	return {
		service,
		setTime: (time: number) => (now = time),
		binding: { requestId, accountId: 'google:synthetic', requestDigest: 'bound-keys-digest' }
	};
}

test('issuer grants a single approving device a stable, short-lived confirmation', async () => {
	const { service, setTime, binding } = fixture('confirmed-request');
	const code = await service.issue(binding);
	expect(/^\d{6}$/.test(code)).toBe(true);
	const request = { ...binding, code, approverId: 'trusted-a' };
	expect(await service.confirm({ ...request, accountId: 'google:other' })).toEqual({
		status: 'invalid'
	});
	expect(await service.confirm({ ...request, requestDigest: 'substituted-keys' })).toEqual({
		status: 'invalid'
	});
	const outcomes = await Promise.all([
		service.confirm(request),
		service.confirm({ ...request, approverId: 'trusted-b' })
	]);
	expect(outcomes.map(({ status }) => status).sort()).toEqual(['confirmed', 'invalid']);
	const winner = outcomes[0].status === 'confirmed' ? 'trusted-a' : 'trusted-b';
	const confirmation = {
		status: 'confirmed',
		...binding,
		approverId: winner,
		expiresAt: 61_000
	};
	setTime(30_000);
	expect(await service.confirm({ ...request, approverId: winner })).toEqual(confirmation);
	setTime(61_000);
	expect(await service.confirm({ ...request, approverId: winner })).toEqual({ status: 'invalid' });
});

test('wrong attempts are atomic across approvers and a replacement issue cannot reset them', async () => {
	const { service, binding } = fixture('exhausted-request');
	const code = await service.issue(binding);
	const wrongCode = code === '000000' ? '000001' : '000000';
	const statuses = await Promise.all(
		Array.from({ length: 10 }, (_, index) =>
			service.confirm({ ...binding, code: wrongCode, approverId: `trusted-${index}` })
		)
	);
	expect(statuses.map(({ status }) => status).sort()).toEqual([
		'exhausted',
		'incorrect',
		'incorrect',
		'incorrect',
		'incorrect',
		'invalid',
		'invalid',
		'invalid',
		'invalid',
		'invalid'
	]);
	expect(await service.confirm({ ...binding, code, approverId: 'trusted-a' })).toEqual({
		status: 'invalid'
	});
	expect(
		await service.issue(binding).then(
			() => true,
			() => false
		)
	).toBe(false);
	const row = await db
		.prepare('SELECT code_mac, wrong_attempts FROM enrollment_codes WHERE request_id = ?')
		.bind(binding.requestId)
		.first<{ code_mac: string; wrong_attempts: number }>();
	expect(row?.wrong_attempts).toBe(5);
	expect(row?.code_mac.length).toBe(64);
	expect(row?.code_mac === code).toBe(false);
});

test('an expired code releases no confirmation, even with no previous attempts', async () => {
	const { service, setTime, binding } = fixture('expired-request');
	const code = await service.issue(binding);
	setTime(601_000);
	expect(await service.confirm({ ...binding, code, approverId: 'trusted-a' })).toEqual({
		status: 'invalid'
	});
});
