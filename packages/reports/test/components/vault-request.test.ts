import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import VaultRequest from '../../src/components/projects-sessions/hub-home/VaultRequest.svelte';

const now = 1_800_000_000_000;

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

test('renders safe request metadata and strips extra secret fields', () => {
	const leaked = {
		id: 'req-synthetic-1',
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
			onTakeOver: () => {}
		}
	});
	expect(body).toContain('Sign in to example.test');
	expect(body).toContain('Runner A');
	expect(body).toContain('45s left');
	expect(body).toContain('482910');
	expect(body).toContain('Approve');
	expect(body).toContain('Deny');
	expect(body).toContain('Take over');
	expect(body).not.toContain('TOP-SECRET-SYNTHETIC-1');
	expect(body).not.toContain('DO-NOT-RENDER-PASSWORD');
	expect(body).not.toContain('DO-NOT-RENDER-TOKEN');
	expect(body).not.toContain('4111-1111-1111-1111');
	expect(body).not.toContain('999');
});

test('expired or terminal requests disable actions and hide unprovided take over', () => {
	const { body } = render(VaultRequest, {
		props: {
			request: {
				id: 'req-expired',
				who: 'Runner B',
				what: 'Open test console',
				expiresAt: now,
				code: 'not-a-code'
			},
			now,
			onApprove: () => {},
			onDeny: () => {}
		}
	});
	expect(body).toContain('Expired');
	expect(body).not.toContain('not-a-code');
	expect(body).not.toContain('Take over');
	expect(body.match(/disabled=""/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
});
