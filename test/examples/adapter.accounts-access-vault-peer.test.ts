import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { VaultPeerAdapter } from '../../src/adapters/accounts-access/VaultPeerAdapter';

const absoluteMessage = 'Vault peer binary path must be absolute.';

/** Runs the callback with a CommonJS stand-in for the native peer addon, then removes it. */
function withPeerBinding(source: string, run: (binary: string) => void): void {
	const dir = mkdtempSync(join(tmpdir(), 'vault-peer-example-'));
	try {
		const binary = join(dir, 'peer.cjs');
		writeFileSync(binary, source);
		run(binary);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test('relative binary path is refused', () => {
	let error: unknown;
	try {
		new VaultPeerAdapter({ binary: 'build/peer.node' });
	} catch (caught) {
		error = caught;
	}
	expect(error).toBeInstanceOf(ExpectedCliError);
	expect((error as Error).message).toBe(absoluteMessage);
	recordExampleCases(
		{
			unitId: 'adapter.accounts-access-vault-peer',
			symbol: 'VaultPeerAdapter',
			state: 'relative-binary-refused',
			evidence: 'examples-cases',
			file: 'relative-binary-refused.json'
		},
		[
			{
				name: 'relative binary path throws an expected CLI error',
				input: { binary: 'build/peer.node' },
				error: absoluteMessage
			}
		]
	);
});

test('uid passes the socket descriptor to the loaded binding', () => {
	withPeerBinding('module.exports = { peerUid: (fd) => fd + 500 };', (binary) => {
		const adapter = new VaultPeerAdapter({ binary });
		const seven = adapter.uid({ _handle: { fd: 7 } } as never);
		const zero = adapter.uid({ _handle: { fd: 0 } } as never);
		expect(seven).toBe(507);
		expect(zero).toBe(500);
		recordExampleCases(
			{
				unitId: 'adapter.accounts-access-vault-peer',
				symbol: 'VaultPeerAdapter',
				state: 'uid-from-binding',
				evidence: 'examples-cases',
				file: 'uid-from-binding.json'
			},
			[
				{ name: 'descriptor 7 maps to uid 507', input: { fd: 7 }, output: seven },
				{ name: 'descriptor 0 maps to uid 500', input: { fd: 0 }, output: zero }
			]
		);
	});
});

test('null answer from the binding is returned as null', () => {
	withPeerBinding('module.exports = { peerUid: () => null };', (binary) => {
		const result = new VaultPeerAdapter({ binary }).uid({ _handle: { fd: 3 } } as never);
		expect(result).toBeNull();
		recordExampleCases(
			{
				unitId: 'adapter.accounts-access-vault-peer',
				symbol: 'VaultPeerAdapter',
				state: 'binding-null-passthrough',
				evidence: 'examples-cases',
				file: 'binding-null-passthrough.json'
			},
			[{ name: 'binding answer null is passed through', input: { fd: 3 }, output: result }]
		);
	});
});

test('socket without a usable descriptor yields null without calling the binding', () => {
	withPeerBinding(
		"module.exports = { peerUid: () => { throw new Error('called'); } };",
		(binary) => {
			const adapter = new VaultPeerAdapter({ binary });
			const cases = [
				{ name: 'stream without a socket handle', input: 'PassThrough without _handle' },
				{ name: 'handle without a descriptor', input: { _handle: {} } },
				{ name: 'negative descriptor', input: { _handle: { fd: -1 } } },
				{ name: 'fractional descriptor', input: { _handle: { fd: 1.5 } } },
				{ name: 'string descriptor', input: { _handle: { fd: '3' } } }
			];
			const sockets = [
				new PassThrough(),
				{ _handle: {} },
				{ _handle: { fd: -1 } },
				{ _handle: { fd: 1.5 } },
				{ _handle: { fd: '3' } }
			];
			const outputs = sockets.map((socket) => adapter.uid(socket as never));
			expect(outputs).toEqual([null, null, null, null, null]);
			recordExampleCases(
				{
					unitId: 'adapter.accounts-access-vault-peer',
					symbol: 'VaultPeerAdapter',
					state: 'bad-descriptor-fails-closed',
					evidence: 'examples-cases',
					file: 'bad-descriptor-fails-closed.json'
				},
				cases.map((entry, index) => ({ ...entry, output: outputs[index] }))
			);
		}
	);
});
