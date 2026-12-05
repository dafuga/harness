import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { vaultPhoneView } from '../../src/utils/accounts-access/vaultPhoneView';

test('Prefers the Harness relay while a login is pending', () => {
	const input = { phase: 'pending', relay: 'up', accessTunnel: 'up', now: 1_000_000 } as const;
	const output = vaultPhoneView(input);
	expect(output).toEqual({ transport: 'harness-relay', expiresAt: 1_600_000 });
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-phone-view',
			symbol: 'vaultPhoneView',
			state: 'prefers-the-harness-relay-while-a-login-is-pending',
			evidence: 'examples-cases',
			file: 'prefers-the-harness-relay-while-a-login-is-pending.json'
		},
		[{ name: 'pending login with both transports reachable', input, output }]
	);
});

test('Falls back to the Access tunnel with a one-time token', () => {
	const input = { phase: 'pending', relay: 'down', accessTunnel: 'up', now: 1_000_000 } as const;
	const output = vaultPhoneView(input);
	expect(output).toEqual({ transport: 'access-tunnel', oneTimeToken: true, expiresAt: 1_600_000 });
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-phone-view',
			symbol: 'vaultPhoneView',
			state: 'falls-back-to-the-access-tunnel-with-a-one-time-token',
			evidence: 'examples-cases',
			file: 'falls-back-to-the-access-tunnel-with-a-one-time-token.json'
		},
		[{ name: 'pending login with relay down and Access tunnel up', input, output }]
	);
});

test('Offers no view when neither transport is reachable', () => {
	const input = {
		phase: 'pending',
		relay: 'down',
		accessTunnel: 'unconfigured',
		now: 1_000_000
	} as const;
	const output = vaultPhoneView(input);
	expect(output).toEqual({
		transport: 'none',
		reason: 'Neither the Harness relay nor the Access tunnel is reachable.'
	});
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-phone-view',
			symbol: 'vaultPhoneView',
			state: 'offers-no-view-when-neither-transport-is-reachable',
			evidence: 'examples-cases',
			file: 'offers-no-view-when-neither-transport-is-reachable.json'
		},
		[{ name: 'pending login with no reachable transport', input, output }]
	);
});

test('Refuses a view once the login is no longer pending', () => {
	const input = { phase: 'approved', relay: 'up', accessTunnel: 'up', now: 1_000_000 } as const;
	const output = vaultPhoneView(input);
	expect(output).toEqual({
		transport: 'none',
		reason: 'Private view is only available while a login is pending.'
	});
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-phone-view',
			symbol: 'vaultPhoneView',
			state: 'refuses-a-view-once-the-login-is-no-longer-pending',
			evidence: 'examples-cases',
			file: 'refuses-a-view-once-the-login-is-no-longer-pending.json'
		},
		[{ name: 'approved login with both transports reachable', input, output }]
	);
});
