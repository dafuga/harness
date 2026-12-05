import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { VaultPeerAdapter } from '../../src/adapters/accounts-access/VaultPeerAdapter';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { createTempDirectorySync } from '../support/temporary';

function withPeerBinding(source: string, run: (path: string) => void) {
	const dir = createTempDirectorySync('vault-peer-example-');
	try {
		const path = join(dir, 'peer.cjs');
		writeFileSync(path, source);
		run(path);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

function socketWithFd(fd: unknown) {
	return { _handle: { fd } } as never;
}

test('a relative binary path is refused', () => {
	let error: unknown;
	try {
		new VaultPeerAdapter({ binary: 'build/peer.node' });
	} catch (caught) {
		error = caught;
	}
	expect(error).toBeInstanceOf(ExpectedCliError);
	expect((error as Error).message).toBe('Vault peer binary path must be absolute.');
	recordExampleCases(
		{
			unitId: 'adapter.accounts-access-vault-peer',
			symbol: 'VaultPeerAdapter.constructor',
			state: 'relative-binary-refused',
			evidence: 'examples-cases',
			file: 'relative-binary-refused.json'
		},
		[
			{
				name: 'relative binary path throws',
				input: { binary: 'build/peer.node' },
				error: 'Vault peer binary path must be absolute.'
			}
		]
	);
});

test('uid passes the socket descriptor to the loaded binding', () => {
	withPeerBinding('module.exports = { peerUid: (fd) => fd + 500 };', (path) => {
		const adapter = new VaultPeerAdapter({ binary: path });
		const seven = adapter.uid(socketWithFd(7));
		const zero = adapter.uid(socketWithFd(0));
		expect(seven).toBe(507);
		expect(zero).toBe(500);
		recordExampleCases(
			{
				unitId: 'adapter.accounts-access-vault-peer',
				symbol: 'VaultPeerAdapter.uid',
				state: 'uid-from-binding',
				evidence: 'examples-cases',
				file: 'uid-from-binding.json'
			},
			[
				{ name: 'fd 7 maps to uid 507', input: { fd: 7 }, output: seven },
				{ name: 'fd 0 maps to uid 500', input: { fd: 0 }, output: zero }
			]
		);
	});
});

test('a null answer from the binding is returned as null', () => {
	withPeerBinding('module.exports = { peerUid: () => null };', (path) => {
		const result = new VaultPeerAdapter({ binary: path }).uid(socketWithFd(3));
		expect(result).toBeNull();
		recordExampleCases(
			{
				unitId: 'adapter.accounts-access-vault-peer',
				symbol: 'VaultPeerAdapter.uid',
				state: 'binding-null-passthrough',
				evidence: 'examples-cases',
				file: 'binding-null-passthrough.json'
			},
			[{ name: 'binding null is returned', input: { fd: 3 }, output: null }]
		);
	});
});

test('a socket without a usable descriptor yields null without calling the binding', () => {
	withPeerBinding("module.exports = { peerUid: () => { throw new Error('called'); } };", (path) => {
		const adapter = new VaultPeerAdapter({ binary: path });
		const unusable: Array<{ name: string; socket: never }> = [
			{ name: 'no handle', socket: new PassThrough() as never },
			{ name: 'handle without fd', socket: { _handle: {} } as never },
			{ name: 'fd -1', socket: socketWithFd(-1) },
			{ name: 'fd 1.5', socket: socketWithFd(1.5) },
			{ name: 'fd as string', socket: socketWithFd('3') }
		];
		const outputs = unusable.map(({ socket }) => adapter.uid(socket));
		for (const output of outputs) expect(output).toBeNull();
		recordExampleCases(
			{
				unitId: 'adapter.accounts-access-vault-peer',
				symbol: 'VaultPeerAdapter.uid',
				state: 'bad-descriptor-fails-closed',
				evidence: 'examples-cases',
				file: 'bad-descriptor-fails-closed.json'
			},
			unusable.map(({ name }, index) => ({ name, input: name, output: outputs[index] }))
		);
	});
});
