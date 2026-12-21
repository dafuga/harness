import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VaultRequest from '../../src/components/projects-sessions/hub-home/VaultRequest.svelte';

const now = 1_800_000_000_000;
const validUuid = '11111111-1111-4111-8111-111111111111';

test('missing or incomplete request shows unavailable state with no sample data', () => {
	for (const request of [
		null,
		undefined,
		{ id: 'r1', who: '', what: 'Sign in' },
		{ id: 'r1', who: 'Runner A', what: '' }
	]) {
		const { body } = render(VaultRequest, {
			props: { request: request as never, now }
		});
		expect(body).toContain('Vault request unavailable.');
		expect(body).not.toContain('Approve');
		expect(body).not.toContain('Deny');
	}
});

test('renders safe request metadata, strips extra secret fields, and blocks web approvals', () => {
	const leaked = {
		id: validUuid,
		who: 'Runner A',
		what: 'Sign in to example.test',
		broker: 'synthetic-mac',
		accountLabel: 'demo-account',
		reason: 'Check staging status',
		code: '482910',
		expiresAt: now + 45_000,
		status: 'waiting',
		secret: 'TOP-SECRET-SYNTHETIC-1',
		password: 'DO-NOT-RENDER-PASSWORD',
		token: 'DO-NOT-RENDER-TOKEN',
		cardNumber: '4111-1111-1111-1111',
		cvv: '999'
	};
	const { body } = render(VaultRequest, {
		props: {
			request: leaked as never,
			now,
			onApprove: () => {},
			onDeny: () => {},
			onTakeOver: () => {},
			onOpenNative: () => {}
		}
	});
	expect(body).toContain('Sign in to example.test');
	expect(body).toContain('Runner A');
	expect(body).toContain('45s left');
	expect(body).toContain('482910');
	expect(body).toContain('Approve or deny in Vault on your paired iPhone.');
	expect(body).toContain('Open Vault on iPhone');
	expect(body).toContain('Take over');
	expect(body).toMatch(/disabled=""[^>]*>\s*Approve/);
	expect(body).toMatch(/disabled=""[^>]*>\s*Deny/);
	for (const forbidden of [
		'TOP-SECRET-SYNTHETIC-1',
		'DO-NOT-RENDER-PASSWORD',
		'DO-NOT-RENDER-TOKEN',
		'4111-1111-1111-1111',
		'999'
	]) {
		expect(body).not.toContain(forbidden);
	}
});

test('verified native device enables Approve and Deny only when the page marks the decision ready', () => {
	const valid = render(VaultRequest, {
		props: {
			request: {
				id: validUuid,
				who: 'Runner A',
				what: 'Approve cloud pairing',
				code: '482910',
				expiresAt: now + 45_000,
				status: 'waiting'
			},
			now,
			verifiedDevice: true,
			decisionReady: true,
			onApprove: () => {},
			onDeny: () => {},
			onOpenNative: () => {}
		}
	}).body;
	expect(valid).toContain('Secrets stay on your paired phone.');
	expect(valid).not.toContain('Open Vault on iPhone');
	expect(valid).not.toMatch(/disabled=""[^>]*>\s*Approve/);
	expect(valid).not.toMatch(/disabled=""[^>]*>\s*Deny/);

	const invalidId = render(VaultRequest, {
		props: {
			request: {
				id: 'req-synthetic-1',
				who: 'Runner A',
				what: 'Non-UUID request',
				code: '482910',
				expiresAt: now + 45_000,
				status: 'waiting'
			},
			now,
			verifiedDevice: true,
			onApprove: () => {},
			onDeny: () => {}
		}
	}).body;
	expect(invalidId).toMatch(/disabled=""[^>]*>\s*Approve/);
	expect(invalidId).toMatch(/disabled=""[^>]*>\s*Deny/);
});

test('expired, unknown, or terminal requests disable actions and hide unprovided take over', () => {
	const expired = render(VaultRequest, {
		props: {
			request: {
				id: validUuid,
				who: 'Runner B',
				what: 'Open test console',
				expiresAt: now,
				code: 'not-a-code'
			},
			now,
			verifiedDevice: true,
			onApprove: () => {},
			onDeny: () => {}
		}
	}).body;
	expect(expired).toContain('Expired');
	expect(expired).not.toContain('not-a-code');
	expect(expired).not.toContain('Take over');
	expect(expired.match(/disabled=""/g)?.length ?? 0).toBeGreaterThanOrEqual(2);

	const unknown = render(VaultRequest, {
		props: {
			request: {
				id: validUuid,
				who: 'Runner C',
				what: 'Unknown status check',
				expiresAt: now + 60_000,
				code: '123456',
				status: 'something-unexpected'
			},
			now,
			verifiedDevice: true,
			onApprove: () => {},
			onDeny: () => {},
			onTakeOver: () => {}
		}
	}).body;
	expect(unknown).toContain('Unavailable');
	expect(unknown.match(/disabled=""/g)?.length ?? 0).toBe(3);
});
