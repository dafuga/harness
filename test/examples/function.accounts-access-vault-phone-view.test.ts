import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { vaultPhoneView, vaultPhoneViewMs } from '../../src/utils/accounts-access/vaultPhoneView';

const unitId = 'function.accounts-access-vault-phone-view';
const symbol = 'vaultPhoneView';
const now = 5_000_000;

test('A private view lasts ten minutes', () => {
	expect(vaultPhoneViewMs).toBe(600000);
	recordExampleCases(
		{
			unitId,
			symbol: 'vaultPhoneViewMs',
			state: 'duration',
			evidence: 'examples-cases',
			file: 'duration.json'
		},
		[{ name: 'ten minute view window', input: { now }, output: vaultPhoneViewMs }]
	);
});

test('The Harness relay is preferred', () => {
	const input = {
		phase: 'pending' as const,
		relay: 'up' as const,
		accessTunnel: 'up' as const,
		now
	};
	const output = vaultPhoneView(input);
	expect(output).toStrictEqual({ transport: 'harness-relay', expiresAt: 5600000 });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'relay-first',
			evidence: 'examples-cases',
			file: 'relay-first.json'
		},
		[{ name: 'pending login with relay and tunnel both up', input, output }]
	);
});

test('The Access tunnel is the fallback with a one-time token', () => {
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

test('No view when neither transport is reachable', () => {
	const reason = 'Neither the Harness relay nor the Access tunnel is reachable.';
	const cases = (['down', 'unconfigured'] as const).map((accessTunnel) => {
		const input = { phase: 'pending' as const, relay: 'down' as const, accessTunnel, now };
		return {
			name: `pending login with relay down and tunnel ${accessTunnel}`,
			input,
			output: vaultPhoneView(input)
		};
	});
	for (const { output } of cases) expect(output).toStrictEqual({ transport: 'none', reason });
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

test('No view outside a pending login', () => {
	const reason = 'Private view is only available while a login is pending.';
	const phases = ['approved', 'operating', 'ended'] as const;
	const cases = phases.map((phase) => {
		const input = { phase, relay: 'up' as const, accessTunnel: 'up' as const, now };
		return {
			name: `${phase} login with relay and tunnel up`,
			input,
			output: vaultPhoneView(input)
		};
	});
	for (const { output } of cases) expect(output).toStrictEqual({ transport: 'none', reason });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'not-pending',
			evidence: 'examples-cases',
			file: 'not-pending.json'
		},
		cases
	);
});
