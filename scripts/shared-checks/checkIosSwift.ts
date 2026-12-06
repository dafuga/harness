// @harness-uid u_sbz3zzk4fx
import type { SharedCheck } from './sharedCheck.types';
import type { IosCandidate, IosRunner } from './checkIosSwift.types';
import { iosVaultPlan } from './checkIosVault';
import { iosProject, iosListingOnly } from './checkIosProject';

const ios = 'packages/desktop/ios/';
const app = `${ios}App/App/`;
const checkFolder = `${ios}Checks/`;
const scripts = 'packages/desktop/scripts/';
const appBuild = 'scripts/check-ios-app-build.ts';
const limits = `${scripts}check-ios-limits.ts`;
/**
 * The desktop tests that read the Swift or the Xcode project and pass with these checks. The two
 * cache tests that also read Remote Swift compile it without the Account types it needs.
 */
export const swiftReaders = [
	'packages/desktop/test/examples/desktop.adapter.ios-account.test.ts',
	'packages/desktop/test/ios-revision-stamp.test.ts',
	'packages/desktop/test/release-hub-origin.test.ts'
];

/** The Mac checks that run iPhone Swift, each with the sources its script compiles. */
const runners: IosRunner[] = [
	{
		id: 'ios-swift:vectors',
		script: `${scripts}check-ios-vectors.ts`,
		compiles: /^(App\/App\/Remote\/Remote(Coding|Crypto)|Checks\/Vectors\/main)\.swift$/
	},
	{
		id: 'ios-swift:native',
		script: `${scripts}check-ios-native.ts`,
		compiles: /^(App\/App\/(Remote|Account|Notifications)|Checks\/Native)\/(?!\w*Plugin\.)[^/]+$/
	},
	{
		id: 'ios-swift:sealed',
		script: `${scripts}check-ios-sealed.ts`,
		compiles: /^(App\/App\/(Remote\/RemoteCoding\.swift$|Sealed\/)|Checks\/Sealed(Interop)?\/)/
	}
];

const isSwift = (path: string) =>
	path.endsWith('.swift') && (path.startsWith(app) || path.startsWith(checkFolder));

const runs = (runner: IosRunner, path: string) => runner.compiles.test(path.slice(ios.length));

function readerCheck(readers: string[]): SharedCheck {
	const files = readers.map((path) => path.replace('packages/desktop/', ''));
	return {
		id: 'ios-swift:tests',
		cwd: 'packages/desktop',
		// They open no browser, so any Mac may run them; one worker keeps the Swift compiles calm.
		command: ['bun', 'x', '--no-install', 'vitest', 'run', '--maxWorkers=1', ...files],
		timeoutMs: 900_000
	};
}

function check(id: string, script: string, timeoutMs: number): SharedCheck {
	return { id, command: ['bun', script], timeoutMs };
}

/** The checks of the changed iPhone Swift that the Vault checks do not compile. */
function swiftPlan(candidate: IosCandidate, vaultCovers: (path: string) => boolean) {
	const { changed, tree, project } = candidate;
	const listed = iosListingOnly(project);
	const swift = changed.filter(isSwift);
	if (!tree.includes(appBuild) || (!swift.length && !listed)) return undefined;
	const present = runners.filter(
		(runner) => tree.includes(runner.script) && swift.some((path) => runs(runner, path))
	);
	const built = listed || swift.some((path) => path.startsWith(app) && !vaultCovers(path));
	const checks = present.map(({ id, script }) => check(id, script, 900_000));
	if (built) checks.push(check('ios-swift:app', appBuild, 1_800_000));
	if (tree.includes(limits)) checks.push(check('ios-swift:limits', limits, 300_000));
	const readers = swiftReaders.filter((path) => tree.includes(path));
	if (readers.length) checks.push(readerCheck(readers));
	const compiled = (path: string) => {
		// A removed file has nothing left to compile; the build proves nothing still needs it.
		if (!tree.includes(path)) return true;
		if (path.startsWith(checkFolder)) return present.some((runner) => runs(runner, path));
		return project.after.includes(`/* ${path.slice(path.lastIndexOf('/') + 1)} in Sources */`);
	};
	return {
		checks,
		tests: readers,
		covers: (path: string) => (path === iosProject ? listed : isSwift(path) && compiled(path))
	};
}

/** The Mac-only checks of an iPhone Swift change, planned beside the impact selection. */
export function iosPlan(candidate: IosCandidate, platform: NodeJS.Platform) {
	const vault = iosVaultPlan(candidate.changed, candidate.tree, platform);
	const swift = swiftPlan(candidate, (path) => vault?.covers(path) ?? false);
	if (!vault && !swift) return undefined;
	return {
		mac: platform === 'darwin',
		tests: [...(vault?.tests ?? []), ...(swift?.tests ?? [])],
		checks: [...(vault?.checks ?? []), ...(swift?.checks ?? [])],
		covers: (path: string) => Boolean(vault?.covers(path) || swift?.covers(path))
	};
}
