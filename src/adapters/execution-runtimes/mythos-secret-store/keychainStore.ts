// @harness-uid u_mykc7n4p2a
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type { MythosSecretBackendDriver } from '../MythosSecretStoreAdapter.types';

/** Finds deploy/mythos/mythos-keychain.swift from source or bundled CLI paths. */
export function defaultKeychainSource(
	from: string = dirname(fileURLToPath(import.meta.url))
): string {
	for (let dir = from; ; dir = dirname(dir)) {
		const candidate = join(dir, 'deploy', 'mythos', 'mythos-keychain.swift');
		if (existsSync(candidate)) return candidate;
		if (dirname(dir) === dir) {
			throw new ExpectedCliError('Could not locate deploy/mythos/mythos-keychain.swift.');
		}
	}
}

/** Ensures the Security.framework stdin/stdout helper is compiled with mode 0700. */
export function ensureKeychainBinary(binaryPath: string, swiftSource: string): string {
	if (existsSync(binaryPath)) return binaryPath;
	mkdirSync(dirname(binaryPath), { recursive: true, mode: 0o700 });
	const compiled = spawnSync('swiftc', ['-O', swiftSource, '-o', binaryPath], {
		stdio: ['ignore', 'ignore', 'pipe'],
		encoding: 'utf8',
		timeout: 60_000
	});
	if (compiled.status !== 0) {
		throw new ExpectedCliError('Failed to compile mythos-keychain helper.');
	}
	return binaryPath;
}

/** macOS Keychain backend using Security.framework via stdin/stdout (no secrets in argv). */
export function createKeychainDriver(
	binaryPath: string,
	swiftSource: string
): MythosSecretBackendDriver {
	const runOp = (
		op: 'set' | 'get' | 'has' | 'delete',
		service: string,
		account: string,
		input?: string
	) => {
		const bin = ensureKeychainBinary(binaryPath, swiftSource);
		return spawnSync(bin, [op, service, account], {
			input,
			encoding: 'utf8',
			stdio: [input !== undefined ? 'pipe' : 'ignore', 'pipe', 'ignore'],
			timeout: 15_000
		});
	};
	return {
		set(service, account, secret) {
			const res = runOp('set', service, account, secret);
			if (res.status !== 0) throw new ExpectedCliError('Failed to store secret in Keychain.');
		},
		get(service, account) {
			const res = runOp('get', service, account);
			if (res.status === 2) return null;
			if (res.status !== 0) throw new ExpectedCliError('Failed to read secret from Keychain.');
			return res.stdout;
		},
		has(service, account) {
			const res = runOp('has', service, account);
			if (res.status === 2) return false;
			if (res.status !== 0) throw new ExpectedCliError('Failed to query Keychain.');
			return true;
		},
		delete(service, account) {
			const res = runOp('delete', service, account);
			if (res.status !== 0) throw new ExpectedCliError('Failed to delete secret from Keychain.');
		}
	};
}
