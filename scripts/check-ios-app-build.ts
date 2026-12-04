// @harness-uid u_5jbzfna4jq
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { followed } from '../packages/desktop/scripts/ios-build-processes';

const root = resolve(import.meta.dirname, '..');
const app = join(root, 'packages/desktop/ios/App/App');

/** What `cap sync` writes into the app folder. Git ignores it, so a fresh checkout has none. */
const generated: [name: string, content: string | null][] = [
	['public', null],
	['config.xml', '<widget/>\n'],
	['capacitor.config.json', '{}\n']
];

/** Puts an empty stand-in where `cap sync` has not run, and returns the removal of only those. */
export function iosAppStandIns(folder: string): () => void {
	const made = generated.flatMap(([name, content]) => {
		const path = join(folder, name);
		if (existsSync(path)) return [];
		if (content === null) mkdirSync(path);
		else writeFileSync(path, content);
		return [path];
	});
	// The compiler writes macro expansions beside the project; only a new folder is removed.
	const expansions = join(folder, '../swift-generated-sources');
	if (!existsSync(expansions)) made.push(expansions);
	return () => {
		for (const path of made) rmSync(path, { recursive: true, force: true });
	};
}

/** An unsigned simulator build: no identity, team, Keychain or device is involved. */
export function iosAppBuildCommand(configuration: 'Debug' | 'Release'): string[] {
	return [
		'xcodebuild',
		'-jobs',
		process.env.CARGO_BUILD_JOBS ?? '2',
		'-project',
		'ios/App/App.xcodeproj',
		'-scheme',
		'App',
		'-configuration',
		configuration,
		'-sdk',
		'iphonesimulator',
		'-destination',
		'generic/platform=iOS Simulator',
		'-derivedDataPath',
		'.cache/ios/CheckDerivedData',
		'-quiet',
		'CODE_SIGNING_ALLOWED=NO',
		'ARCHS=arm64',
		'build'
	];
}

/**
 * Compiles every Swift file of the iPhone app, the Capacitor bridge files included, through the
 * Xcode project, as Debug and as Release. Nothing is signed, installed or launched.
 */
async function build(): Promise<number> {
	const remove = iosAppStandIns(app);
	try {
		for (const configuration of ['Debug', 'Release'] as const) {
			const built = await followed(iosAppBuildCommand(configuration));
			if (built.left) console.error(built.left);
			if (built.code !== 0) {
				console.error(built.output.trim().split('\n').slice(-40).join('\n'));
				return built.code;
			}
			console.log(`Built the iPhone app for the simulator: ${configuration}, unsigned.`);
		}
		return 0;
	} finally {
		remove();
	}
}

if (import.meta.main) process.exit(await build());
