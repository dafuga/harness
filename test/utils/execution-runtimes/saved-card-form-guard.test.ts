import { expect, test } from 'vitest';
import {
	evaluateCardForm,
	sanitizeCardCloudMetadata,
	verifyCardFormPin
} from '../../../src/utils/execution-runtimes/savedCardFormGuard';
import type { CardPageSnapshot } from '../../../src/utils/execution-runtimes/savedCardFormGuard.types';

const topFrameSnapshot: CardPageSnapshot = {
	pageUrl: 'https://billing.example.test/checkout',
	pageToken: 'tok-page-01',
	merchant: 'Synthetic Shop',
	amount: '$5.00 a month',
	fields: [
		{ role: 'card-number', name: 'cc-number', inIframe: false, frameOrigin: 'https://billing.example.test' },
		{ role: 'expiry-month', name: 'cc-exp-month', inIframe: false, frameOrigin: 'https://billing.example.test' },
		{ role: 'expiry-year', name: 'cc-exp-year', inIframe: false, frameOrigin: 'https://billing.example.test' },
		{ role: 'security-code', name: 'cc-csc', inIframe: false, frameOrigin: 'https://billing.example.test' }
	]
};

test('accepts a same-origin top-frame payment form and pins its recipe digest', () => {
	const result = evaluateCardForm(topFrameSnapshot);
	expect(result.eligible).toBe(true);
	if (!result.eligible) return;
	expect(result.pin.origin).toBe('https://billing.example.test');
	expect(result.pin.pathname).toBe('/checkout');
	expect(result.pin.recipeDigest).toMatch(/^[a-f0-9]{64}$/);
	expect(verifyCardFormPin(result.pin, topFrameSnapshot)).toEqual({ ok: true });
});

test('refuses cross-origin iframes and any iframe-hosted card fields', () => {
	const thirdParty = evaluateCardForm({
		...topFrameSnapshot,
		fields: topFrameSnapshot.fields.map((field) =>
			field.role === 'card-number'
				? { ...field, inIframe: true, frameOrigin: 'https://js.payments.example.invalid' }
				: field
		)
	});
	expect(thirdParty).toEqual({
		eligible: false,
		reason: 'cross-origin-frame',
		message: 'Type the card yourself'
	});

	const sameOriginIframe = evaluateCardForm({
		...topFrameSnapshot,
		fields: topFrameSnapshot.fields.map((field) =>
			field.role === 'security-code' ? { ...field, inIframe: true } : field
		)
	});
	expect(sameOriginIframe).toEqual({
		eligible: false,
		reason: 'cross-origin-frame',
		message: 'Type the card yourself'
	});
});

test('refuses insecure origins, missing merchant/amount, and any change after pinning', () => {
	expect(evaluateCardForm({ ...topFrameSnapshot, pageUrl: 'http://billing.example.test/checkout' })).toEqual({
		eligible: false,
		reason: 'insecure-origin',
		message: 'Type the card yourself'
	});
	expect(evaluateCardForm({ ...topFrameSnapshot, amount: '' })).toEqual({
		eligible: false,
		reason: 'missing-details',
		message: 'Type the card yourself'
	});

	const pinned = evaluateCardForm(topFrameSnapshot);
	if (!pinned.eligible) throw new Error('expected eligible');
	expect(verifyCardFormPin(pinned.pin, { ...topFrameSnapshot, pageToken: 'tok-page-02' }).ok).toBe(false);
	expect(
		verifyCardFormPin(pinned.pin, {
			...topFrameSnapshot,
			pageUrl: 'https://billing.example.test/other'
		}).ok
	).toBe(false);
});

test('sanitizeCardCloudMetadata strips card numbers, expiry, and security codes', () => {
	const safe = sanitizeCardCloudMetadata({
		id: 'card-1',
		label: 'Company card',
		last4: '4111111111111881',
		usedFirst: true,
		number: '4111111111111881',
		month: '12',
		year: '2029',
		verificationCode: '737',
		securityCode: '737',
		cvc: '737'
	});
	expect(safe).toEqual({ id: 'card-1', label: 'Company card', last4: '1881', usedFirst: true });
	expect(JSON.stringify(safe)).not.toContain('737');
	expect(JSON.stringify(safe)).not.toContain('411111111111');
});
