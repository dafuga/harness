import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { issueVaultLease, vaultLease } from '../../src/utils/accounts-access/vaultLease';

test('Issues and claims a lease for its session', () => {
	const lease = issueVaultLease('lease-1', 'sess-1', 1000000);
	const claimed = vaultLease(lease, { type: 'claim', session: 'sess-1', at: 1010000 });
	expect(lease.claimBy).toBe(1060000);
	expect(lease.expiresAt).toBe(1900000);
	expect(lease.phase).toBe('issued');
	expect(claimed).toEqual({
		state: { ...lease, phase: 'active', lastActivity: 1010000 },
		accepted: true
	});
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-lease',
			symbol: 'issueVaultLease',
			state: 'issues-and-claims-a-lease-for-its-session',
			evidence: 'examples-cases',
			file: 'issues-and-claims-a-lease-for-its-session.json'
		},
		[
			{
				name: 'issues a lease with its claim deadline and expiry',
				input: { id: 'lease-1', session: 'sess-1', issuedAt: 1000000 },
				output: lease
			}
		]
	);
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-lease',
			symbol: 'vaultLease',
			state: 'issues-and-claims-a-lease-for-its-session',
			evidence: 'examples-cases',
			file: 'issues-and-claims-a-lease-for-its-session.json'
		},
		[
			{
				name: 'claims the issued lease for its owning session',
				input: { current: lease, event: { type: 'claim', session: 'sess-1', at: 1010000 } },
				output: claimed
			}
		]
	);
});

test('Refuses a claim from another session', () => {
	const lease = issueVaultLease('lease-1', 'sess-1', 1000000);
	const refused = vaultLease(lease, { type: 'claim', session: 'sess-2', at: 1010000 });
	expect(refused.accepted).toBe(false);
	expect(refused.reason).toBe('The lease belongs to another session.');
	expect(refused.state.phase).toBe('issued');
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-lease',
			symbol: 'vaultLease',
			state: 'refuses-a-claim-from-another-session',
			evidence: 'examples-cases',
			file: 'refuses-a-claim-from-another-session.json'
		},
		[
			{
				name: 'refuses a claim from a different session',
				input: { current: lease, event: { type: 'claim', session: 'sess-2', at: 1010000 } },
				output: refused
			}
		]
	);
});

test('Ends an unclaimed or idle lease before the event', () => {
	const lease = issueVaultLease('lease-1', 'sess-1', 1000000);
	const unclaimed = vaultLease(lease, { type: 'tick', at: 1060000 });
	const active = vaultLease(lease, { type: 'claim', session: 'sess-1', at: 1010000 }).state;
	const idle = vaultLease(active, { type: 'activity', at: 1310000 });
	expect(unclaimed.accepted).toBe(false);
	expect(unclaimed.state.ended).toBe('unclaimed');
	expect(unclaimed.reason).toBe('The lease has ended (unclaimed).');
	expect(idle.accepted).toBe(false);
	expect(idle.state.ended).toBe('idle');
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-lease',
			symbol: 'vaultLease',
			state: 'ends-an-unclaimed-or-idle-lease-before-the-event',
			evidence: 'examples-cases',
			file: 'ends-an-unclaimed-or-idle-lease-before-the-event.json'
		},
		[
			{
				name: 'ends an unclaimed lease at its claim deadline',
				input: { current: lease, event: { type: 'tick', at: 1060000 } },
				output: unclaimed
			},
			{
				name: 'ends an active lease after its idle timeout',
				input: { current: active, event: { type: 'activity', at: 1310000 } },
				output: idle
			}
		]
	);
});

test('Clamps lease length to the hard maximum', () => {
	const maximum = issueVaultLease('l', 's', 0, 10 * 3600000);
	const minimum = issueVaultLease('l', 's', 0, 1000);
	expect(maximum.expiresAt).toBe(3600000);
	expect(minimum.expiresAt).toBe(60000);
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-lease',
			symbol: 'issueVaultLease',
			state: 'clamps-lease-length-to-the-hard-maximum',
			evidence: 'examples-cases',
			file: 'clamps-lease-length-to-the-hard-maximum.json'
		},
		[
			{
				name: 'clamps a recipe length above one hour',
				input: { id: 'l', session: 's', issuedAt: 0, leaseMs: 36000000 },
				output: maximum
			},
			{
				name: 'clamps a recipe length below one minute',
				input: { id: 'l', session: 's', issuedAt: 0, leaseMs: 1000 },
				output: minimum
			}
		]
	);
});
