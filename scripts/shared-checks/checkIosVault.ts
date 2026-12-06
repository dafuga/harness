// @harness-uid u_sbz3zzk4fx
import type { SharedCheck } from './sharedCheck.types';

const vault = 'packages/desktop/ios/App/App/Vault/';
const typeScript = 'scripts/check-ios-vault-types.ts';
/** The Capacitor bridge needs the Xcode project's packages, so these checks cannot compile it. */
const uncompiled = `${vault}App/HarnessVaultPlugin.swift`;
/** Every test that compiles Vault Swift with swiftc. All of them skip away from macOS. */
const tests = [
	'test/credential-vault-account-match.e2e.test.ts',
	'test/credential-vault-ios-decision-key.e2e.test.ts',
	'test/credential-vault-ios-handoff.e2e.test.ts',
	'test/credential-vault-ios-move.e2e.test.ts',
	'test/credential-vault-ios-phone-sign-in.e2e.test.ts',
	'test/credential-vault-ios-private-entry.e2e.test.ts',
	'test/credential-vault-ios.e2e.test.ts',
	'test/credential-vault-recovery-backup.e2e.test.ts',
	'test/credential-vault-release.e2e.test.ts'
];

const isVaultSwift = (path: string) => path.startsWith(vault) && path.endsWith('.swift');

/** The Vault Swift also compiles this file from outside its folder. */
const shared = 'packages/desktop/ios/App/App/Remote/RemoteCoding.swift';

/** The test drivers live beside the tests and are compiled into them. */
const isVaultDriver = (path: string) =>
	path.startsWith('test/support/credential-vault/') && path.endsWith('.swift');

/** The Mac-only checks of a change to the iPhone Vault, planned beside the impact selection. */
export function iosVaultPlan(changed: string[], tree: string[], platform: NodeJS.Platform) {
	const touched = changed.filter(
		(path) => isVaultSwift(path) || isVaultDriver(path) || path === shared
	);
	if (!touched.length || !tree.includes(typeScript)) return undefined;
	const present = tests.filter((path) => tree.includes(path));
	const checks: SharedCheck[] = [
		{ id: 'ios-vault:types', command: ['bun', typeScript], timeoutMs: 600_000 },
		{
			id: 'ios-vault:tests',
			// One worker, so the background-priority Swift compiles do not starve each other.
			command: ['bun', 'x', '--no-install', 'vitest', 'run', '--maxWorkers=1', ...present],
			timeoutMs: 1_800_000
		}
	];
	return {
		mac: platform === 'darwin',
		tests: present,
		checks,
		covers: (path: string) => (isVaultSwift(path) && path !== uncompiled) || isVaultDriver(path)
	};
}
