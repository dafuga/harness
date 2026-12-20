import { FakePhone, randomNonce } from '../../../../test/support/credential-vault/phone';
import { VaultDeviceRepository } from '../../../../src/repositories/accounts-access/VaultDeviceRepository';
import { afterEach, expect, test, vi } from 'vitest';
import { fixture } from '../cloudGrantFixture';
import { relay } from '../../src/routes/(accounts-access)/api/protected-browser/relay';
import { SecureBrowserServerFactory } from '../../src/lib/factories/SecureBrowserServerFactory';
import { VaultServerFactory } from '../../src/lib/factories/VaultServerFactory';

afterEach(() => {
	vi.useRealTimers();
});

test.each(['late', 'mismatched', 'expired', 'browser'])(
	'MOCK refuses %s Vault confirmation',
	async (mode) => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const { send, sign, sqlite } = await fixture((row) => {
			if (mode === 'late') vi.setSystemTime(expiresAt);
			return mode === 'mismatched' ? { id: 'other' } : row;
		});
		const expiresAt = Date.now() + (mode === 'expired' ? 0 : 10000);
		const id = crypto.randomUUID(),
			code = '123456';
		try {
			sqlite
				.prepare(
					"INSERT INTO cloud_grants(id,code,public_key,pair_until,expires_at) VALUES(?,?,'fixture',?,?)"
				)
				.run(id, code, Date.now() + 30000, expiresAt);
			const signature =
				mode === 'browser'
					? await sign('list', Date.now())
					: await sign('approve', id, code, expiresAt);
			const result = await send(
				'approve',
				{ id, code, expiresAt, signature, verified: true },
				'browser'
			);
			expect(result.status).toBe(403);
			expect(await result.json()).toEqual({ error: 'refused' });
		} finally {
			sqlite.close();
		}
	}
);

const actor = {
	id: 'owner',
	email: 'owner@example.test',
	name: 'owner',
	emailVerified: true as const
};
const owner = {
	kind: 'native' as const,
	resource: 'projects',
	actor,
	idHash: 'fixture',
	parentHash: null,
	createdAt: 1,
	expiresAt: Date.now() + 60000,
	revokedAt: null
};
const settings = {
	HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: actor.id,
	BROWSER_ACCESS_ID: 'fixture',
	BROWSER_ACCESS_SECRET: 'mock'
};
const proof = {
	deviceId: 'phone',
	nonce: 'A'.repeat(43),
	signature: 'A'.repeat(86),
	payload: 'e30'
};
function request(body: unknown = proof, path = 'viewer-grant') {
	return new Request('https://hub.example/api/protected-browser?path=/v1/private-browser/' + path, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
}

test('MOCK a Vault decision cannot replace browser proof or a live owner', async () => {
	const send = vi.fn(async () => Response.json({ status: 'approved' }));
	for (const session of [
		{ ...owner, expiresAt: 1 },
		{ ...owner, revokedAt: 1 }
	])
		expect((await relay(request(), session, settings, send)).status).toBe(403);
	expect((await relay(request({ approved: true, verified: true }), owner, settings, send)).ok).toBe(
		false
	);
	expect(send).not.toHaveBeenCalled();
});

test('MOCK browser receipt is bound to the route and strips unrelated data', async () => {
	const send = async () => Response.json({ status: 'approved', secret: 'fixture' });
	expect(await (await relay(request(), owner, settings, send)).json()).toEqual({
		status: 'approved'
	});
	expect((await relay(request(proof, 'submit'), owner, settings, send)).status).toBe(502);
	expect(
		(
			await relay(request(proof, 'offer'), owner, settings, async () =>
				Response.json({ offer: { expiresAt: 1 } })
			)
		).status
	).toBe(502);
});

test('MOCK only live signed offers with a canonical HTTPS origin pass through', async () => {
	const offer = {
		executor: 'fixture',
		origin: 'https://site.example',
		tabId: 'tab',
		field: 'input',
		action: 'fill',
		recipeDigest: 'a'.repeat(64),
		requestId: crypto.randomUUID(),
		runnerFingerprint: 'b'.repeat(64),
		runnerPublicKey: proof.nonce,
		expiresAt: Date.now() + 30000
	};
	const check = (value: unknown, signature: string | undefined) =>
		relay(request(proof, 'offer'), owner, settings, async () =>
			Response.json({ offer: value, signature })
		);
	expect(await (await check(offer, proof.signature)).json()).toEqual({
		offer,
		signature: proof.signature
	});
	expect((await check(offer, undefined)).status).toBe(502);
	for (const origin of [
		'http://site.example',
		'https://user@site.example',
		'https://site.example/redirect',
		'https://site.example#fragment'
	]) {
		expect((await check({ ...offer, origin }, proof.signature)).status).toBe(502);
	}
	expect((await check({ ...offer, expiresAt: Date.now() }, proof.signature)).status).toBe(502);
});

test('MOCK fixed broker verifies the decision key and consumes a browser nonce once', async () => {
	const phone = new FakePhone();
	const origin = 'https://pb-mac.novaylo.com';
	const route = '/v1/private-browser/viewer-grant';
	const devices = new VaultDeviceRepository(
		[
			{
				id: phone.deviceId,
				signingKey: phone.signingKey,
				decisionKey: phone.decisionKey,
				role: 'approver'
			}
		],
		origin,
		phone.seal,
		Date.now
	);
	function nonce() {
		const scope = {
			requestPath: '/v1/private-browser/challenge',
			responsePath: route,
			expiresAt: Date.now() + 20000
		};
		return devices.issueSigned(phone.prove(origin, scope.requestPath, randomNonce()), scope).nonce;
	}
	async function broker(url: string, init: RequestInit) {
		expect(url).toBe(origin + route);
		try {
			devices.authenticateDecisionRoute(route, JSON.parse(String(init.body)), 'required');
			return Response.json({ status: 'approved' });
		} catch {
			return Response.json({ error: 'fixture' }, { status: 403 });
		}
	}
	const code = { code: '123456' };
	const polling = phone.prove(origin, route, nonce(), code);
	expect((await relay(request(polling), owner, settings, broker)).status).toBe(403);
	const decision = phone.proveDecision(origin, route, nonce(), code);
	expect((await relay(request(decision), owner, settings, broker)).status).toBe(200);
	expect((await relay(request(decision), owner, settings, broker)).status).toBe(403);
});

test('MOCK VaultServerFactory fails closed on equal or malformed keys and non-UUID revoke id', async () => {
	const db = {
		prepare: () => {
			throw new Error('unused');
		}
	} as unknown as Parameters<typeof VaultServerFactory>[0];
	const sig = 'A'.repeat(86);
	const keyA = 'A'.repeat(87);
	const keyB = 'B'.repeat(87);
	const call = (action: string, body: unknown, phone: string, device: string) =>
		VaultServerFactory(db, action, body as Record<string, unknown>, {
			HARNESS_CLOUD_PHONE_KEY: phone,
			HARNESS_CLOUD_DEVICE_KEY: device
		});
	expect((await call('list', { timestamp: Date.now(), signature: sig }, keyA, keyA)).status).toBe(
		403
	);
	expect(
		(await call('list', { timestamp: Date.now(), signature: sig }, 'short', 'other')).status
	).toBe(403);
	expect((await call('revoke', { id: 'not-a-uuid', signature: sig }, keyA, keyB)).status).toBe(400);
	expect((await call('approve', null, keyA, keyB)).status).toBe(400);
});

test('MOCK SecureBrowserServerFactory enforces path allowlist and post-creation revocation', () => {
	const live = { ...owner, expiresAt: Date.now() + 60000, revokedAt: null as number | null };
	const policy = SecureBrowserServerFactory(live, actor.id)!;
	const ok = [
		['/v1/device/requests', '{}'],
		['/api/cloud-grants/list', '{}'],
		['/v1/private-browser/viewer-grant', JSON.stringify(proof)]
	];
	const bad = [
		['/api/cloud-grants/request', '{}'],
		['/api/cloud-grants/status', '{}'],
		['/api/cloud-grants/start', '{}'],
		['/v1/device/../agent', '{}'],
		['/v1/private-browser/viewer-grant', '{"approved":true}']
	];
	for (const [path, body] of ok) expect(policy.permits(path, body)).toBe(true);
	for (const [path, body] of bad) expect(policy.permits(path, body)).toBe(false);
	live.revokedAt = Date.now();
	expect(policy.permits('/v1/device/requests', '{}')).toBe(false);
});
