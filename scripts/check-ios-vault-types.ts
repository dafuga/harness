// @harness-uid u_gp5di5cruk
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const app = 'packages/desktop/ios/App/App';
const plugin = 'HarnessVaultPlugin.swift';

/** The Vault Swift that compiles without the Xcode project: all of it but the Capacitor bridge. */
export function iosVaultSources(root: string): string[] {
	const vault = readdirSync(join(root, app, 'Vault'), { recursive: true, encoding: 'utf8' })
		.filter((name) => name.endsWith('.swift') && !name.endsWith(plugin))
		.sort()
		.map((name) => join(app, 'Vault', name));
	return [join(app, 'Remote/RemoteCoding.swift'), ...vault];
}

/**
 * Type-checks the iPhone Vault Swift of the current checkout against the iOS SDK, once as Debug
 * and once as Release, at the app's deployment target. Nothing is built, signed or installed.
 */
function typeCheck(sources: string[]): number {
	for (const flags of [['-D', 'DEBUG'], []]) {
		const target = ['-typecheck', '-target', 'arm64-apple-ios14.0-simulator'];
		const { status } = spawnSync(
			'xcrun',
			['-sdk', 'iphonesimulator', 'swiftc', ...target, ...flags, ...sources],
			{ stdio: 'inherit' }
		);
		if (status !== 0) return status ?? 1;
	}
	console.log(`Type-checked ${sources.length} Swift files for iOS, Debug and Release.`);
	return 0;
}

if (import.meta.main) process.exit(typeCheck(iosVaultSources('.')));
