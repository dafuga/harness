import { createHash } from 'node:crypto';
import { test } from 'vitest';
import {
	vaultCdpHandoff,
	vaultChromiumArgs
} from '../../src/utils/accounts-access/vaultCdpHandoff';
import type { VaultCdpLease } from '../../src/utils/accounts-access/vaultCdpHandoff.types';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const lease: VaultCdpLease = {
	lease: {
		id: 'l1',
		session: 's1',
		phase: 'active',
		issuedAt: 0,
		claimBy: 1000,
		expiresAt: 10000,
		lastActivity: 0,
		disconnectedAt: null,
		reconnects: 0,
		ended: null
	},
	sessionUid: 501,
	tokenDigest: createHash('sha256').update('tok').digest('hex'),
	socketPath: '/tmp/cdp.sock'
};

test('Allows the session user with the right token', () => {
	const input = { peerUid: 501, token: 'tok', at: 5000 };
	const output = vaultCdpHandoff(lease, input);
	expect(output).toEqual({ allowed: true });
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-cdp-handoff',
			symbol: 'vaultCdpHandoff',
			state: 'allows-the-session-user-with-the-right-token',
			evidence: 'examples-cases',
			file: 'allows-the-session-user-with-the-right-token.json'
		},
		[
			{
				name: 'active lease session user presents its token before expiry',
				input: { lease, connection: input },
				output
			}
		]
	);
});

test('Refuses an ended or expired lease', () => {
	const expiredInput = { peerUid: 501, token: 'tok', at: 10000 };
	const expiredOutput = vaultCdpHandoff(lease, expiredInput);
	const endedLease = { ...lease, lease: { ...lease.lease, phase: 'ended' as const } };
	const endedInput = { peerUid: 501, token: 'tok', at: 5000 };
	const endedOutput = vaultCdpHandoff(endedLease, endedInput);
	expect(expiredOutput).toEqual({ allowed: false, reason: 'The lease has ended.' });
	expect(endedOutput).toEqual({ allowed: false, reason: 'The lease has ended.' });
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-cdp-handoff',
			symbol: 'vaultCdpHandoff',
			state: 'refuses-an-ended-or-expired-lease',
			evidence: 'examples-cases',
			file: 'refuses-an-ended-or-expired-lease.json'
		},
		[
			{
				name: 'connection at the expiry boundary',
				input: { lease, connection: expiredInput },
				output: expiredOutput
			},
			{
				name: 'connection after lease ended',
				input: { lease: endedLease, connection: endedInput },
				output: endedOutput
			}
		]
	);
});

test('Refuses another user or a wrong token', () => {
	const cases = [
		{ peerUid: 502, token: 'tok', at: 5000 },
		{ peerUid: null, token: 'tok', at: 5000 },
		{ peerUid: 501, token: 'nope', at: 5000 }
	];
	const outputs = cases.map((input) => vaultCdpHandoff(lease, input));
	expect(outputs).toEqual([
		{ allowed: false, reason: 'Only the requesting session user may connect.' },
		{ allowed: false, reason: 'Only the requesting session user may connect.' },
		{ allowed: false, reason: 'The handoff token is wrong.' }
	]);
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-cdp-handoff',
			symbol: 'vaultCdpHandoff',
			state: 'refuses-another-user-or-a-wrong-token',
			evidence: 'examples-cases',
			file: 'refuses-another-user-or-a-wrong-token.json'
		},
		cases.map((connection, index) => ({
			name: ['different peer UID', 'unknown peer UID', 'incorrect token'][index],
			input: { lease, connection },
			output: outputs[index]
		}))
	);
});

test('Rejects Chromium args with a TCP debugging port', () => {
	const acceptedInput = ['--remote-debugging-pipe'];
	const acceptedOutput = vaultChromiumArgs(acceptedInput);
	const missingPipeInput = ['--headless'];
	const tcpInput = ['--remote-debugging-pipe', '--remote-debugging-port=9222'];
	expect(acceptedOutput).toEqual(acceptedInput);
	expect(() => vaultChromiumArgs(missingPipeInput)).toThrow(
		'Chromium must start with --remote-debugging-pipe.'
	);
	expect(() => vaultChromiumArgs(tcpInput)).toThrow('--remote-debugging-port=9222');
	const output = {
		accepted: acceptedOutput,
		missingPipeError: 'Chromium must start with --remote-debugging-pipe.',
		tcpDebuggingError:
			'Chromium must not open a TCP debugging endpoint: --remote-debugging-port=9222'
	};
	recordExampleCases(
		{
			unitId: 'function.accounts-access-vault-cdp-handoff',
			symbol: 'vaultCdpHandoff',
			state: 'rejects-chromium-args-with-a-tcp-debugging-port',
			evidence: 'examples-cases',
			file: 'rejects-chromium-args-with-a-tcp-debugging-port.json'
		},
		[
			{
				name: 'pipe-only args are returned unchanged',
				input: acceptedInput,
				output: acceptedOutput
			},
			{
				name: 'args without pipe are rejected',
				input: missingPipeInput,
				output: { error: output.missingPipeError }
			},
			{
				name: 'TCP debugging port is rejected',
				input: tcpInput,
				output: { error: output.tcpDebuggingError }
			}
		]
	);
});
