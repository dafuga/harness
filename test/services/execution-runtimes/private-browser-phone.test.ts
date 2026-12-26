import { expect, test, vi } from 'vitest';
import { measureWorkload } from '../../support/measureWorkload';
import { VaultDeviceRepository } from '../../../src/repositories/accounts-access/VaultDeviceRepository';
import { releasedHold } from '../../support/releasedHold';
import { PrivateBrowserGateService } from '../../../src/services/execution-runtimes/PrivateBrowserGateService';
import { PrivateBrowserPhoneService } from '../../../src/services/execution-runtimes/PrivateBrowserPhoneService';
import { FakePhone } from '../../support/credential-vault/phone';

const brokerOrigin = 'https://vault.fixture.test';
const offerPath = '/v1/private-browser/offer';
const submitPath = '/v1/private-browser/submit';
const reviewed = {
	executor: 'mb2-fixture',
	origin: 'https://provider.fixture.test',
	tabId: 'SYNTHETIC-TAB-1',
	field: 'fixture-card-number',
	recipeDigest: 'b'.repeat(64),
	action: 'submit-fixture-card'
};
const fieldValue = 'synthetic-private-canary';

function enrolledPhones(now: () => number) {
	const phone = new FakePhone();
	const wrongPhone = new FakePhone('other-phone');
	const devices = new VaultDeviceRepository(
		[phone, wrongPhone].map(({ deviceId, signingKey, decisionKey }) => ({
			id: deviceId,
			signingKey,
			decisionKey,
			role: 'approver'
		})),
		brokerOrigin,
		phone.seal,
		now
	);
	return { phone, wrongPhone, devices };
}

async function fixture() {
	const clock = { now: 1_800_000_000_000 };
	const { phone, wrongPhone, devices } = enrolledPhones(() => clock.now);
	const [revokeInput, disposeForm] = [vi.fn(async () => undefined), vi.fn(async () => undefined)];
	const verifyResult = vi.fn(async () => true);
	const cleanup = { revokeInput, disposeForm, verifyResult };
	const gate = new PrivateBrowserGateService(cleanup, releasedHold());
	await gate.recover();
	const request = await gate.request(phone.deviceId);
	if (!request) throw new Error('Synthetic request was rejected');
	const submitField = vi.fn(async (_scope: unknown, secret: Buffer, _signal: AbortSignal) => {
		expect(secret.equals(Buffer.from(fieldValue))).toBe(true);
	});
	const service = new PrivateBrowserPhoneService({
		signOffer: () => 'synthetic-signature',
		gate,
		devices,
		submitField,
		now: () => clock.now
	});
	const offer = () => {
		const response = service.offer(request.requestId, phone.deviceId, reviewed);
		if (!response) throw new Error('Synthetic offer was rejected');
		return response;
	};
	const proof = (
		offered: ReturnType<typeof offer>,
		updates = {},
		device = phone,
		...[path = submitPath, value = fieldValue]: [string?, string?]
	) => {
		const { runnerPublicKey, ...scope } = offered;
		const sealed = phone.seal.seal(runnerPublicKey, offered.requestId, Buffer.from(value));
		const { nonce } = devices.issue(device.deviceId);
		return device.proveDecision(brokerOrigin, path, nonce, { ...scope, sealed, ...updates });
	};
	return {
		offer,
		proof,
		phone,
		devices,
		clock,
		wrongPhone,
		service,
		gate,
		request,
		submitField,
		revokeInput,
		disposeForm,
		verifyResult
	};
}

test('accepts one enrolled phone submission, never returns the field and clears plaintext', async () => {
	await measureWorkload(
		'service.execution-runtimes-private-browser-phone',
		'verify-signed-phone-delivery',
		async () => {
			const { offer, proof, service, gate, submitField, verifyResult } = await fixture();
			const offered = offer();
			const signed = proof(offered);
			expect(await service.submit(signed)).toBe('completed');
			expect(submitField).toHaveBeenCalledTimes(1);
			const [scope, observed] = submitField.mock.calls[0];
			expect(scope).toEqual(reviewed);
			expect(observed.every((byte) => byte === 0)).toBe(true);
			expect(verifyResult).toHaveBeenCalledTimes(1);
			expect(gate.status()).toBe('ready');
			expect(await service.submit(signed)).toBe('unavailable');
		}
	);
});

test('rejects signed scope changes, another enrolled phone, the wrong route and expired delivery', async () => {
	const { offer, proof, clock, phone, wrongPhone, devices, service, gate, request, submitField } =
		await fixture();
	const offered = offer();
	const poll = (device: FakePhone) => {
		const { nonce } = devices.issue(device.deviceId);
		return device.prove(brokerOrigin, offerPath, nonce);
	};
	expect(service.activeOffer(poll(phone))).toEqual(offered);
	expect(service.activeOffer(poll(wrongPhone))).toBeUndefined();
	for (const changes of [
		{ executor: 'other-executor' },
		{ origin: 'https://different.fixture.test' },
		{ tabId: 'OTHER-TAB' },
		{ field: 'different-field' },
		{ action: 'different-action' },
		{ requestId: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa' },
		{ recipeDigest: 'c'.repeat(64) },
		{ expiresAt: offered.expiresAt + 1 },
		{ runnerFingerprint: 'a'.repeat(64) }
	]) {
		expect(await service.submit(proof(offered, changes))).toBe('unavailable');
	}
	expect(await service.submit(proof(offered, {}, wrongPhone))).toBe('unavailable');
	await expect(service.submit(proof(offered, {}, undefined, '/different'))).rejects.toMatchObject({
		status: 401
	});
	const { runnerPublicKey, ...scope } = offered;
	const sealed = phone.seal.seal(runnerPublicKey, offered.requestId, Buffer.from(fieldValue));
	const pollingNonce = devices.issue(phone.deviceId).nonce;
	await expect(
		service.submit(phone.prove(brokerOrigin, submitPath, pollingNonce, { ...scope, sealed }))
	).rejects.toMatchObject({ status: 401 });
	clock.now = offered.expiresAt;
	expect(service.activeOffer(poll(phone))).toBeUndefined();
	expect(await service.submit(proof(offered))).toBe('unavailable');
	expect(submitField).not.toHaveBeenCalled();
	expect(await gate.cancel(request.requestId)).toBe(true);
});

test('a refusal ends only the request it names, at once, and releases nothing', async () => {
	const { offer, phone, devices, service, gate, request, submitField, disposeForm } =
		await fixture();
	const offered = offer();
	const refuse = (requestId: string) => {
		const { nonce } = devices.issue(phone.deviceId);
		return phone.proveDecision(brokerOrigin, submitPath, nonce, { requestId, decision: 'deny' });
	};
	expect(await service.submit(refuse('00000000-0000-4000-8000-000000000000'))).toBe('unavailable');
	const unsigned = { ...refuse(offered.requestId), signature: 'A'.repeat(86) };
	await expect(service.submit(unsigned)).rejects.toMatchObject({ status: 401 });
	expect(gate.status()).toBe('private');
	expect(await service.submit(refuse(offered.requestId))).toBe('refused');
	expect(gate.status()).toBe('ready');
	expect(gate.receipt()).toEqual({ requestId: request.requestId, outcome: 'aborted' });
	expect(submitField).not.toHaveBeenCalled();
	expect(disposeForm).toHaveBeenCalledTimes(2);
	expect(await service.submit(refuse(offered.requestId))).toBe('unavailable');
});

test('cancelling during delivery aborts and drains the script before disposing the form', async () => {
	const { offer, proof, service, gate, request, submitField, disposeForm } = await fixture();
	const started = Promise.withResolvers<AbortSignal>();
	const ongoing = Promise.withResolvers<void>();
	submitField.mockImplementationOnce(async (_scope, _secret, signal) => {
		started.resolve(signal);
		await ongoing.promise;
	});
	const delivery = service.submit(proof(offer()));
	const signal = await started.promise;
	expect(gate.permitsInput(request.requestId, 'test-iphone')).toBe(false);
	expect(await gate.finish(request.requestId, 'test-iphone')).toBe(false);
	const cancelled = gate.cancel(request.requestId);
	expect(signal.aborted).toBe(true);
	expect(disposeForm).toHaveBeenCalledTimes(1);
	expect(await gate.read(async () => 'unsafe')).toBeUndefined();
	ongoing.resolve();
	expect(await cancelled).toBe(true);
	expect(await delivery).toBe('unavailable');
	expect(disposeForm).toHaveBeenCalledTimes(2);
	expect(gate.status()).toBe('ready');
});

test('a reviewed payment offer accepts all fields once, in the order the device approved', async () => {
	const { phone, request, service, proof, submitField } = await fixture();
	const fields = ['fixture-card-number', 'fixture-expiry', 'fixture-security-code'];
	const scope = { ...reviewed, field: 'fixture-payment', fields };
	const offered = service.offer(request.requestId, phone.deviceId, scope);
	expect(offered).toMatchObject(scope);
	if (!offered) throw new Error('No offer for the reviewed private form');
	const values = JSON.stringify(['fixture-value-a', 'fixture-value-b', 'fixture-value-c']);
	expect(
		await service.submit(
			proof(offered, { fields: [...fields].reverse() }, phone, submitPath, values)
		)
	).toBe('unavailable');
	expect(
		await service.submit(proof(offered, { fields: undefined }, phone, submitPath, values))
	).toBe('unavailable');
	submitField.mockImplementationOnce(async (received, bytes) => {
		expect(received).toEqual(scope);
		expect(bytes.equals(Buffer.from(values))).toBe(true);
	});
	expect(await service.submit(proof(offered, {}, phone, submitPath, values))).toBe('completed');
	expect(submitField).toHaveBeenCalledTimes(1);
});

test('a sealed entry missing a reviewed field aborts before invoking the browser', async () => {
	const { phone, request, service, proof, submitField, gate } = await fixture();
	const scope = { ...reviewed, fields: ['fixture-card-number', 'fixture-expiry'] };
	const offered = service.offer(request.requestId, phone.deviceId, scope);
	expect(offered).toBeDefined();
	if (!offered) throw new Error('No offer for the reviewed private form');
	const incomplete = proof(offered, {}, phone, submitPath, JSON.stringify(['fixture-value-a']));
	expect(await service.submit(incomplete)).toBe('unavailable');
	expect(submitField).not.toHaveBeenCalled();
	expect(gate.receipt()).toEqual({ requestId: request.requestId, outcome: 'aborted' });
});
