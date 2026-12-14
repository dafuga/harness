import { expect, test } from 'vitest';
import { VaultSealAdapter } from '../../../src/adapters/accounts-access/VaultSealAdapter';
import { VaultDeviceRepository } from '../../../src/repositories/accounts-access/VaultDeviceRepository';
import { measureWorkload } from '../../support/measureWorkload';
import { FakePhone, randomNonce } from '../../support/credential-vault/phone';

const origin = 'https://vault.example.test';
const queuePath = '/v1/device/requests';

function setup(role: 'approver' | 'recovery' = 'approver', withDecisionKey = role === 'approver') {
	let clock = 1_000_000;
	const phone = new FakePhone();
	const devices = new VaultDeviceRepository(
		[
			{
				id: phone.deviceId,
				role,
				signingKey: phone.signingKey,
				...(withDecisionKey ? { decisionKey: phone.decisionKey } : {})
			}
		],
		origin,
		new VaultSealAdapter(),
		() => clock
	);
	return { phone, devices, advance: (ms: number) => (clock += ms) };
}

test('a challenge answers exactly one signed proof', () => {
	const { phone, devices } = setup();
	const { nonce } = devices.issue(phone.deviceId);
	const proof = phone.prove(origin, queuePath, nonce);
	expect(() => devices.authenticate(queuePath, proof)).not.toThrow();
	expect(() => devices.authenticate(queuePath, proof)).toThrow('invalid or expired');
});

test('expired challenges, other paths and other origins are refused', () => {
	const { phone, devices, advance } = setup();
	const late = devices.issue(phone.deviceId).nonce;
	advance(30_000);
	expect(() => devices.authenticate(queuePath, phone.prove(origin, queuePath, late))).toThrow();
	const path = devices.issue(phone.deviceId).nonce;
	expect(() =>
		devices.authenticate(queuePath, phone.prove(origin, '/v1/device/decision', path))
	).toThrow();
	const other = devices.issue(phone.deviceId).nonce;
	expect(() =>
		devices.authenticate(queuePath, phone.prove('https://evil.example.test', queuePath, other))
	).toThrow();
});

test('a signed challenge start is short-lived, single-use and scoped to its route', async () => {
	await measureWorkload('repository.accounts-access-vault-device', 'issue-scoped-challenge', () => {
		const { phone, devices, advance } = setup();
		const requestPath = '/v1/private-browser/challenge';
		const scope = { requestPath, responsePath: queuePath, expiresAt: 1_020_000 };
		const proof = phone.prove(origin, requestPath, randomNonce());
		for (let outstanding = 0; outstanding < 64; outstanding += 1) {
			devices.issue(phone.deviceId);
		}
		expect(() => devices.issue(phone.deviceId)).toThrow('Too many device challenges');
		const { nonce } = devices.issueSigned(proof, scope);
		expect(() => devices.issueSigned(proof, scope)).toThrow('invalid or expired');
		const unrelated = '/v1/private-browser/submit';
		expect(() => devices.authenticate(unrelated, phone.prove(origin, unrelated, nonce))).toThrow(
			'invalid or expired'
		);
		const fresh = phone.prove(origin, requestPath, randomNonce());
		advance(20_000);
		expect(() => devices.issueSigned(fresh, scope)).toThrow('invalid or expired');
	});
});

test('unknown and recovery devices cannot get approval challenges', () => {
	expect(() => setup().devices.issue('stranger')).toThrow('not enrolled');
	const recovery = setup('recovery');
	expect(() => recovery.devices.issue(recovery.phone.deviceId)).toThrow('does not allow');
});

const binding = {
	recipeDigest: 'e'.repeat(64),
	runnerFingerprint: 'f'.repeat(64),
	method: 'oauth-device' as const,
	mode: 'read' as const,
	account: 'synthetic-owner',
	session: 'session-1',
	action: 'read-roster',
	host: 'mb2',
	leaseMs: 900_000
};
const deny = {
	decision: 'deny' as const,
	requestId: 'a'.repeat(32),
	runnerFingerprint: binding.runnerFingerprint,
	recipeDigest: binding.recipeDigest
};
test('decisions require a distinct enrolled decision key and reject the polling key', () => {
	const { phone, devices } = setup();
	const pollingNonce = devices.issue(phone.deviceId).nonce;
	expect(() =>
		devices.authenticateDecision(
			phone.decide(origin, pollingNonce, deny, { ...binding, usePollingKey: true }),
			binding
		)
	).toThrow('invalid or expired');
	const decisionNonce = devices.issue(phone.deviceId).nonce;
	expect(() =>
		devices.authenticateDecision(phone.decide(origin, decisionNonce, deny, binding), binding)
	).not.toThrow();

	expect(
		() =>
			new VaultDeviceRepository(
				[
					{
						id: phone.deviceId,
						role: 'approver',
						signingKey: phone.signingKey,
						decisionKey: phone.signingKey
					}
				],
				origin
			)
	).toThrow('Decision key must differ from signing key');
});

test('alternate key encodings and duplicate ids cannot erase decision protection', () => {
	const { phone, devices } = setup();
	const pinned = devices.approverDevice(phone.deviceId);
	expect(() => devices.enroll({ ...pinned, decisionKey: undefined })).toThrow('Conflicting');
	expect(
		() => new VaultDeviceRepository([{ ...pinned, decisionKey: phone.signingKey + '=' }], origin)
	).toThrow('must differ');
	const route = '/v1/private-browser/submit';
	expect(devices.isSigned(route, phone.prove(origin, route, randomNonce()))).toBe(false);
	expect(devices.isSigned(route, phone.proveDecision(origin, route, randomNonce()))).toBe(true);
});

test('a device without a pinned decision key keeps deciding with its existing key', () => {
	const legacy = setup('approver', false);
	const unpinnedNonce = legacy.devices.issue(legacy.phone.deviceId).nonce;
	expect(() =>
		legacy.devices.authenticateDecision(
			legacy.phone.decide(origin, unpinnedNonce, deny, binding),
			binding
		)
	).toThrow('invalid or expired');
	const legacyNonce = legacy.devices.issue(legacy.phone.deviceId).nonce;
	expect(() =>
		legacy.devices.authenticateDecision(
			legacy.phone.decide(origin, legacyNonce, deny, { ...binding, usePollingKey: true }),
			binding
		)
	).not.toThrow();
});

test('decision routes reject polling-key proofs and require the decision key', () => {
	const { phone, devices } = setup();
	const route = '/v1/private-browser/viewer-grant';
	const scope = {
		requestPath: '/v1/private-browser/challenge',
		responsePath: route,
		expiresAt: 1_020_000
	};
	const first = devices.issueSigned(phone.prove(origin, scope.requestPath, randomNonce()), scope);
	expect(() =>
		devices.authenticateDecisionRoute(
			route,
			phone.prove(origin, route, first.nonce, { code: '123456' }),
			'required'
		)
	).toThrow('invalid or expired');
	const second = devices.issueSigned(phone.prove(origin, scope.requestPath, randomNonce()), scope);
	expect(() =>
		devices.authenticateDecisionRoute(
			route,
			phone.proveDecision(origin, route, second.nonce, { code: '123456' }),
			'required'
		)
	).not.toThrow();
});
