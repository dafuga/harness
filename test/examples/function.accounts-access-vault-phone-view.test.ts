import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { vaultPhoneView, vaultPhoneViewMs } from '../../src/utils/accounts-access/vaultPhoneView';

const now = 5_000_000;
const unitId = 'function.accounts-access-vault-phone-view';
const symbol = 'vaultPhoneView';

test('a private view lasts ten minutes', () => {
	expect(vaultPhoneViewMs).toBe(600000);
	recordExampleCases(
		{ unitId, symbol, state: 'duration', evidence: 'examples-cases', file: 'duration.json' },
		[{ name: 'private view duration in milliseconds', input: null, output: vaultPhoneViewMs }]
	);
});

test('the Harness relay is preferred when it is up', () => {
	const input = {
		phase: 'pending' as const,
		relay: 'up' as const,
		accessTunnel: 'up' as const,
		now
	};
	const output = vaultPhoneView(input);
	expect(output).toStrictEqual({ transport: 'harness-relay', expiresAt: 5600000 });
	recordExampleCases(
		{ unitId, symbol, state: 'relay-first', evidence: 'examples-cases', file: 'relay-first.json' },
		[{ name: 'pending login with relay and tunnel up', input, output }]
	);
});

test('the Access tunnel is the fallback with a one-time token', () => {
	const input = {
		phase: 'pending' as const,
		relay: 'down' as const,
		accessTunnel: 'up' as const,
		now
	};
	const output = vaultPhoneView(input);
	expect(output).toStrictEqual({
		transport: 'access-tunnel',
		oneTimeToken: true,
		expiresAt: 5600000
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'access-tunnel',
			evidence: 'examples-cases',
			file: 'access-tunnel.json'
		},
		[{ name: 'pending login with relay down and tunnel up', input, output }]
	);
});

test('no view is offered when neither transport is reachable', () => {
	const reason = 'Neither the Harness relay nor the Access tunnel is reachable.';
	const cases = (['down', 'unconfigured'] as const).map((accessTunnel) => {
		const input = { phase: 'pending' as const, relay: 'down' as const, accessTunnel, now };
		const output = vaultPhoneView(input);
		expect(output).toStrictEqual({ transport: 'none', reason });
		return { name: `pending login with tunnel ${accessTunnel} and relay down`, input, output };
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'no-transport',
			evidence: 'examples-cases',
			file: 'no-transport.json'
		},
		cases
	);
});

test('no view is offered outside a pending login', () => {
	const reason = 'Private view is only available while a login is pending.';
	const cases = (['approved', 'operating', 'ended'] as const).map((phase) => {
		const input = { phase, relay: 'up' as const, accessTunnel: 'up' as const, now };
		const output = vaultPhoneView(input);
		expect(output).toStrictEqual({ transport: 'none', reason });
		return { name: `${phase} login with relay and tunnel up`, input, output };
	});
	recordExampleCases(
		{ unitId, symbol, state: 'not-pending', evidence: 'examples-cases', file: 'not-pending.json' },
		cases
	);
});
