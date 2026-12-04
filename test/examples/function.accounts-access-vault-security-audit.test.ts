import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { vaultSecurityAudit } from '../../src/utils/accounts-access/vaultSecurityAudit';
import type { VaultSecurityEvent } from '../../src/utils/accounts-access/vaultSecurityAudit.types';

test('A missing log is unverifiable', () => {
	const input = { events: null, window: { from: 100, to: 200, leaseSessions: [] } };
	const output = vaultSecurityAudit(input.events, input.window);

	expect(output).toEqual({
		verdict: 'unverifiable',
		reason: 'The provider security log could not be read.'
	});
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-security-audit',
			symbol: 'vaultSecurityAudit',
			state: 'missing-log-is-unverifiable',
			evidence: 'examples-cases',
			file: 'missing-log-is-unverifiable.json'
		},
		[{ name: 'the provider log is unavailable', input, output }]
	);
});

test("Clean when only the lease's own sessions appear in the window", () => {
	const events: VaultSecurityEvent[] = [
		{ kind: 'login', at: 150, session: 's1' },
		{ kind: 'other', at: 160 },
		{ kind: 'token-created', at: 50 }
	];
	const input = {
		events,
		window: { from: 100, to: 200, leaseSessions: ['s1'] }
	};
	const output = vaultSecurityAudit(input.events, input.window);

	expect(output).toEqual({ verdict: 'clean', checked: 2 });
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-security-audit',
			symbol: 'vaultSecurityAudit',
			state: 'clean-when-only-lease-sessions-appear-in-window',
			evidence: 'examples-cases',
			file: 'clean-when-only-lease-sessions-appear-in-window.json'
		},
		[{ name: 'the lease login and ordinary event are in range', input, output }]
	);
});

test('Alerts on foreign sessions and alarming changes', () => {
	const events: VaultSecurityEvent[] = [
		{ kind: 'session-created', at: 150, session: 's2' },
		{ kind: 'mfa-changed', at: 180 },
		{ kind: 'login', at: 190 },
		{ kind: 'login', at: 195, session: 's1' }
	];
	const input = { events, window: { from: 100, to: 200, leaseSessions: ['s1'] } };
	const output = vaultSecurityAudit(input.events, input.window);

	expect(output).toEqual({ verdict: 'alert', findings: events.slice(0, 3) });
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-security-audit',
			symbol: 'vaultSecurityAudit',
			state: 'alerts-on-foreign-sessions-and-alarming-changes',
			evidence: 'examples-cases',
			file: 'alerts-on-foreign-sessions-and-alarming-changes.json'
		},
		[{ name: 'foreign session and security changes occur in range', input, output }]
	);
});
