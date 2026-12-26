import { createHash } from 'node:crypto';
import { Duplex } from 'node:stream';
import { expect, test, vi } from 'vitest';
import { LightBrowserViewAdapter } from '../../../src/adapters/execution-runtimes/LightBrowserViewAdapter';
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
const paypalRecipeDigest = createHash('sha256')
	.update(
		'v1|paypal-card-mb2|https://www.paypal.com/myaccount/money/cards/new|fill-card|payment-details|cc-number,cc-exp,cc-csc|MM/YY|no-submit'
	)
	.digest('hex');

function topFrame(overrides: Partial<CardPageSnapshot> = {}): CardPageSnapshot {
	return {
		pageUrl: 'https://shop.example.test/checkout/pay?session=secret-query#frag',
		pageToken: 'tok-01',
		fields: [
			{ role: 'card-number', name: 'cc-number', inIframe: false, frameOrigin: 'https://shop.example.test' },
			{ role: 'expiry-month', name: 'cc-exp-month', inIframe: false, frameOrigin: 'https://shop.example.test' },
			{ role: 'expiry-year', name: 'cc-exp-year', inIframe: false, frameOrigin: 'https://shop.example.test' },
			{ role: 'security-code', name: 'cc-csc', inIframe: false, frameOrigin: 'https://shop.example.test' }
		],
		...overrides
	};
}

function fakeLightBrowser(
	readSnapshot: () => CardPageSnapshot,
	onClear: () => void
): LightBrowserViewAdapter {
	return new LightBrowserViewAdapter({
		connect: () => {
			let buffer = '';
			return new Duplex({
				read() {},
				write(chunk, _enc, done) {
					buffer += chunk.toString('utf8');
					const lines = buffer.split('\n');
					buffer = lines.pop() ?? '';
					for (const line of lines) {
						if (!line.trim()) continue;
						const req = JSON.parse(line) as { ask: string };
						if (req.ask === 'card_form') {
							try {
								this.push(JSON.stringify({ ok: readSnapshot() }) + '\n');
							} catch {
								this.push(JSON.stringify({ error: 'page-changed' }) + '\n');
							}
						} else if (req.ask === 'clear_card_fields') {
							onClear();
							this.push(JSON.stringify({ ok: null }) + '\n');
						}
					}
					done();
				}
			});
		}
	});
}

async function setup(
	readSnapshot: () => CardPageSnapshot,
	submitImpl: () => Promise<void> = async () => undefined
) {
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
	const cleared = vi.fn();
	const browser = fakeLightBrowser(readSnapshot, cleared);
	const submitField = vi.fn(submitImpl);
	const service = new PrivateBrowserPhoneService({
		signOffer: () => 'sig',
		gate,
		devices,
		cardFormGuard: browser.cardFormGuard(),
		submitField,
		now: () => clock.now
	});
	const prove = (offered: NonNullable<Awaited<ReturnType<typeof service.offerCard>>>) => {
		const { runnerPublicKey, ...scope } = offered;
		const sealed = phone.seal.seal(runnerPublicKey, offered.requestId, Buffer.from(syntheticCard));
		const { nonce } = devices.issue(phone.deviceId);
		return phone.proveDecision(brokerOrigin, submitPath, nonce, { ...scope, sealed });
	};
	return { service, req, phone, submitField, cleared, browser, prove };
}

test('light browser E2E at /checkout/pay carries path to phone, pins digest, and fills synthetic card', async () => {
	let reads = 0;
	const { service, req, phone, submitField, cleared, browser, prove } = await setup(() => {
		reads++;
		return topFrame();
	});
	try {
		const offered = await service.offerCard(req.requestId, phone.deviceId, {
			executor: 'exec-pinned-1',
			tabId: '11111111-1111-4111-8111-111111111111'
		});
		expect(offered).toBeDefined();
		expect(offered!.origin).toBe('https://shop.example.test');
		expect(offered!.path).toBe('/checkout/pay');
		expect(offered!.recipeDigest).toBe(
			savedCardRecipeDigest('exec-pinned-1', 'https://shop.example.test', '/checkout/pay')
		);
		expect(JSON.stringify(offered)).not.toContain('secret-query');
		expect(JSON.stringify(offered)).not.toContain('frag');

		expect(await service.submit(prove(offered!))).toBe('completed');
		expect(submitField).toHaveBeenCalledTimes(1);
		expect(cleared).not.toHaveBeenCalled();
		expect(reads).toBe(3);
	} finally {
		browser.close();
	}
});

test('clears fields in finally if filling throws halfway or second check throws/drifts', async () => {
	const halfFail = await setup(
		() => topFrame(),
		async () => {
			throw new Error('fill failed mid-way');
		}
	);
	try {
		const offered = await halfFail.service.offerCard(halfFail.req.requestId, halfFail.phone.deviceId, {
			executor: 'exec-pinned-1',
			tabId: '11111111-1111-4111-8111-111111111111'
		});
		expect(await halfFail.service.submit(halfFail.prove(offered!))).toBe('unavailable');
		expect(halfFail.cleared).toHaveBeenCalledTimes(1);
	} finally {
		halfFail.browser.close();
	}

	let step = 0;
	const postThrow = await setup(() => {
		step++;
		if (step >= 3) throw new Error('page crashed');
		return topFrame();
	});
	try {
		const offered = await postThrow.service.offerCard(postThrow.req.requestId, postThrow.phone.deviceId, {
			executor: 'exec-pinned-1',
			tabId: '11111111-1111-4111-8111-111111111111'
		});
		expect(await postThrow.service.submit(postThrow.prove(offered!))).toBe('unavailable');
		expect(postThrow.cleared).toHaveBeenCalledTimes(1);
	} finally {
		postThrow.browser.close();
	}
});

test('refuses unpinned saved-card fill on arbitrary shop while keeping existing PayPal route', async () => {
	const unpinned = await setup(() => topFrame());
	try {
		const directOffer = unpinned.service.offer(unpinned.req.requestId, unpinned.phone.deviceId, {
			executor: 'exec-pinned-1',
			origin: 'https://shop.example.test',
			path: '/checkout/pay',
			tabId: '11111111-1111-4111-8111-111111111111',
			field: 'payment-details',
			fields: ['card-number', 'expiry-month', 'expiry-year', 'security-code'],
			action: 'fill-card',
			recipeDigest: savedCardRecipeDigest('exec-pinned-1', 'https://shop.example.test', '/checkout/pay')
		});
		expect(await unpinned.service.submit(unpinned.prove(directOffer!))).toBe('unavailable');
		expect(unpinned.submitField).not.toHaveBeenCalled();
	} finally {
		unpinned.browser.close();
	}

	const paypal = await setup(() => topFrame());
	try {
		const paypalOffer = paypal.service.offer(paypal.req.requestId, paypal.phone.deviceId, {
			executor: 'paypal-card-mb2',
			origin: 'https://www.paypal.com',
			tabId: '11111111-1111-4111-8111-111111111111',
			field: 'payment-details',
			fields: ['card-number', 'expiry-month', 'expiry-year', 'security-code'],
			action: 'fill-card',
			recipeDigest: paypalRecipeDigest
		});
		expect(await paypal.service.submit(paypal.prove(paypalOffer!))).toBe('completed');
		expect(paypal.submitField).toHaveBeenCalledTimes(1);
	} finally {
		paypal.browser.close();
	}
});
