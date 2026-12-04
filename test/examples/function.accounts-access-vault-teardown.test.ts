import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { vaultTeardown, vaultTeardownLimits } from '../../src/utils/accounts-access/vaultTeardown';

test('Orders a full browser teardown with two security log reads', () => {
	const input = {
		teardown: { logout: '/logout', revoke: 'api', securityLog: 'audit-log' },
		browser: true,
		leaseStartedAt: 1000,
		endedAt: 10000
	};
	const output = vaultTeardown(input);
	expect(output).toEqual([
		{ step: 'close-cdp-endpoint', by: 130000 },
		{ step: 'provider-logout', path: '/logout', by: 130000 },
		{ step: 'revoke-sessions', via: 'api', by: 130000 },
		{ step: 'remove-container', by: 130000 },
		{ step: 'verify-removal', by: 130000 },
		{ step: 'security-log', source: 'audit-log', at: 10000, from: 1000 },
		{ step: 'security-log', source: 'audit-log', at: 910000, from: 1000 }
	]);
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-teardown',
			symbol: 'vaultTeardown',
			state: 'orders-full-browser-teardown-with-two-log-reads',
			evidence: 'examples-cases',
			file: 'orders-full-browser-teardown-with-two-log-reads.json'
		},
		[{ name: 'browser lease with logout, revocation and audit log', input, output }]
	);
});

test('Flags the teardown unverifiable without a security log', () => {
	const input = {
		teardown: { logout: '/logout', revoke: null, securityLog: null },
		browser: false,
		leaseStartedAt: 1000,
		endedAt: 10000
	};
	const output = vaultTeardown(input);
	expect(output).toEqual([
		{ step: 'close-cdp-endpoint', by: 130000 },
		{ step: 'flag-unverifiable', reason: 'The recipe has no security log source.', at: 10000 }
	]);
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-teardown',
			symbol: 'vaultTeardown',
			state: 'flags-unverifiable-without-a-security-log',
			evidence: 'examples-cases',
			file: 'flags-unverifiable-without-a-security-log.json'
		},
		[{ name: 'non-browser lease with no security log source', input, output }]
	);
});

test('Exposes the completion and recheck limits', () => {
	expect(vaultTeardownLimits).toEqual({ completeMs: 120000, recheckMs: 900000 });
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-teardown',
			symbol: 'vaultTeardownLimits',
			state: 'exposes-completion-and-recheck-limits',
			evidence: 'examples-cases',
			file: 'exposes-completion-and-recheck-limits.json'
		},
		[
			{
				name: 'teardown completion and security log recheck limits',
				input: {},
				output: vaultTeardownLimits
			}
		]
	);
});
