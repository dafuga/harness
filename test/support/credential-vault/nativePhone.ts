import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const ios = 'packages/desktop/ios/App/App';

/** Builds the iPhone app's own pairing and signing sources into a synthetic macOS phone. */
export function compileNativePhone(binary: string): string {
	const core = `${ios}/Vault/Core`;
	const vaultSources = readdirSync(core).filter((file) => file.endsWith('.swift'));
	const swiftArguments = [
		'swiftc',
		`${ios}/Remote/RemoteCoding.swift`,
		`${ios}/Vault/VaultApprovalRequest.swift`,
		`${ios}/Vault/VaultApprovalCrypto.swift`,
		`${ios}/Vault/VaultLegacyAdd.swift`,
		...vaultSources.map((file) => join(core, file)),
		'test/support/credential-vault/iosPhone.swift',
		'test/support/credential-vault/iosLegacyAdd.swift',
		'test/support/credential-vault/iosPhoneSignIn.swift',
		'-o',
		binary
	];
	// The low-priority check lane compiles with a cold module cache, about ten times slower.
	execFileSync('xcrun', swiftArguments, { timeout: 180_000 });
	return binary;
}

export function nativePhone(binary: string) {
	const child = spawn(binary, [], { stdio: ['pipe', 'pipe', 'ignore'] });
	const closed = once(child, 'close');
	const lines = createInterface({ input: child.stdout });
	const iterator = lines[Symbol.asyncIterator]();
	async function read<T>(): Promise<T> {
		const line = await iterator.next();
		if (line.done) throw new Error('The synthetic native phone ended early.');
		return JSON.parse(line.value) as T;
	}
	return {
		read,
		write<T>(body: unknown): Promise<T> {
			child.stdin.write(JSON.stringify(body) + '\n');
			return read<T>();
		},
		async close(): Promise<void> {
			child.stdin.end();
			await closed;
			lines.close();
		}
	};
}
