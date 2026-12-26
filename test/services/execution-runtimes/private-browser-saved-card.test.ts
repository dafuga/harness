import { expect, test, vi } from 'vitest';
import { VaultDeviceRepository } from '../../../src/repositories/accounts-access/VaultDeviceRepository';
import { releasedHold } from '../../support/releasedHold';
import { PrivateBrowserGateService } from '../../../src/services/execution-runtimes/PrivateBrowserGateService';
import { PrivateBrowserPhoneService } from '../../../src/services/execution-runtimes/PrivateBrowserPhoneService';
import { savedCardRecipeDigest } from '../../../src/utils/execution-runtimes/savedCardFormGuard';
import type { CardPageSnapshot } from '../../../src/utils/execution-runtimes/savedCardFormGuard.types';
import { FakePhone } from '../../support/credential-vault/phone';

const brokerOrigin = 'https://vault.fixture.test';
const submitPath = '/v1/private-browser/submit';
const syntheticCard = JSON.stringify(['4111111111111881', '12', '2029', '737']);

function topFrame(overrides: Partial<CardPageSnapshot> = {}): CardPageSnapshot {
	return {
		pageUrl: 'https://billing.example.test/checkout?session=secret-query#frag',
		pageToken: 'tok-01',
		fields: [
			{ role: 'card-number', name: 'cc-number', inIframe: false, frameOrigin: 'https://billing.example.test' },
			{ role: 'expiry-month', name: 'cc-exp-month', inIframe: false, frameOrigin: 'https://billing.example.test' },
			{ role: 'expiry-year', name: 'cc-exp-year', inIframe: false, frameOrigin: 'https://billing.example.test' },
			{ role: 'security-code', name: 'cc-csc', inIframe: false, frameOrigin: 'https://billing.example.test' }
		],
		...overrides
	};
}

async function setup(readSnapshot: () => CardPageSnapshot) {
	const clock = { now: 1_800_000_000_000 };
	const phone = new FakePhone();
	const devices = new VaultDeviceRepository(
		[{ id: phone.deviceId, signingKey: phone.signingKey, decisionKey: phone.decisionKey, role: 'approver' }],
		brokerOrigin,
		phone.seal,
		() => clock.now
	);
	const gate = new PrivateBrowserGateService(
		{
			revokeInput: vi.fn(async () => undefined),
			disposeForm: vi.fn(async () => undefined),
			verifyResult: vi.fn(async () => true)
		},
		releasedHold()
	);
	await gate.recover();
	const req = await gate.request(phone.deviceId);
	if (!req) throw new Error('expected gate request');
	const clearFields = vi.fn(async () => undefined);
	const submitField = vi.fn(async () => undefined);
	const service = new PrivateBrowserPhoneService({
		signOffer: () => 'sig',
		gate,
		devices,
		cardFormGuard: { readSnapshot, clearFields },
		submitField,
		now: () => clock.now
	});
	const prove = (offered: NonNullable<Awaited<ReturnType<typeof service.offerCard>>>) => {
		const { runnerPublicKey, ...scope } = offered;
		const sealed = phone.seal.seal(runnerPublicKey, offered.requestId, Buffer.from(syntheticCard));
		const { nonce } = devices.issue(phone.deviceId);
		return phone.proveDecision(brokerOrigin, submitPath, nonce, { ...scope, sealed });
	};
	return { service, req, phone, submitField, clearFields, prove };
}

test('real path strips query/fragment, pins digest, fills top-frame synthetic card, and checks before & after', async () => {
	let reads = 0;
	const { service, req, phone, submitField, clearFields, prove } = await setup(() => {
		reads++;
		return topFrame();
	});
	const offered = await service.offerCard(req.requestId, phone.deviceId, {
		executor: 'exec-pinned-1',
		tabId: '11111111-1111-4111-8111-111111111111'
	});
	expect(offered).toBeDefined();
	expect(offered!.recipeDigest).toBe(
		savedCardRecipeDigest('exec-pinned-1', 'https://billing.example.test', '/checkout')
	);
	expect(JSON.stringify(offered)).not.toContain('secret-query');
	expect(JSON.stringify(offered)).not.toContain('frag');

	expect(await service.submit(prove(offered!))).toBe('completed');
	expect(submitField).toHaveBeenCalledTimes(1);
	expect(clearFields).not.toHaveBeenCalled();
	// 1 read at offerCard + 1 before fill + 1 after fill before stream resumes.
	expect(reads).toBe(3);
});

test('refuses cross-origin iframe at offer, aborts on pre-fill change, and clears on post-fill change', async () => {
	const iframe = await setup(() =>
		topFrame({
			fields: topFrame().fields.map((f) =>
				f.role === 'card-number' ? { ...f, inIframe: true, frameOrigin: 'https://pay.other.invalid' } : f
			)
		})
	);
	expect(
		await iframe.service.offerCard(iframe.req.requestId, iframe.phone.deviceId, {
			executor: 'exec-pinned-1',
			tabId: '11111111-1111-4111-8111-111111111111'
		})
	).toBeUndefined();

	let step = 0;
	const postChange = await setup(() => {
		step++;
		return step >= 3 ? topFrame({ pageToken: 'tok-navigated-after-fill' }) : topFrame();
	});
	const offered = await postChange.service.offerCard(postChange.req.requestId, postChange.phone.deviceId, {
		executor: 'exec-pinned-1',
		tabId: '11111111-1111-4111-8111-111111111111'
	});
	expect(await postChange.service.submit(postChange.prove(offered!))).toBe('unavailable');
	expect(postChange.clearFields).toHaveBeenCalledTimes(1);
});
