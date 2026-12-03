import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { checkPlan } from '../scripts/shared-checks/checkPlanning';
import type { Change } from './shared-check-ios-swift.test.types';
import { createTempDirectorySync } from './support/temporary';

const swiftReaders = [
	'packages/desktop/test/examples/desktop.adapter.ios-account.test.ts',
	'packages/desktop/test/ios-revision-stamp.test.ts',
	'packages/desktop/test/release-hub-origin.test.ts'
];
const app = 'packages/desktop/ios/App/App';
const iosProject = 'packages/desktop/ios/App/App.xcodeproj/project.pbxproj';
const checks = 'packages/desktop/ios/Checks';
const script = (name: string) => `packages/desktop/scripts/check-ios-${name}.ts`;
const scripts = [
	'scripts/check-ios-app-build.ts',
	'scripts/check-ios-vault-types.ts',
	...['vectors', 'native', 'sealed', 'limits'].map(script),
	...swiftReaders
];
const listed = (file: string) =>
	`\t\t\t\tAA11 /* ${file} in Sources */,\n\t\t\t\tBB22 /* ${file} */,\n`;
const folders: string[] = [];

afterEach(() => {
	for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function temporary(): string {
	const folder = createTempDirectorySync('harness-ios-swift-check-');
	folders.push(folder);
	return folder;
}

function write(root: string, path: string, content: string) {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), content);
}

function candidate({ files, unlisted = [], project }: Change) {
	const repo = temporary();
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
	const commit = (message: string) => {
		git('add', '.');
		git('-c', 'user.name=Check', '-c', 'user.email=check@example.com', 'commit', '-qm', message);
		return git('rev-parse', 'HEAD').trim();
	};
	const names = files
		.filter((path) => path.startsWith(app) && !unlisted.includes(path))
		.map((path) => listed(path.slice(path.lastIndexOf('/') + 1)))
		.join('');
	git('init', '-q');
	write(repo, 'package.json', '{"name":"fixture"}\n');
	for (const path of scripts) write(repo, path, 'export {};\n');
	write(repo, iosProject, project?.[0] ?? names);
	for (const path of files) write(repo, path, '// before\n');
	const base = commit('Baseline');
	for (const path of files) write(repo, path, '// after\n');
	if (project) write(repo, iosProject, project[1]);
	const head = commit('Change');
	return { repo, base, commit: head, tree: git('rev-parse', 'HEAD^{tree}').trim() };
}

async function planned(change: Change, platform: typeof process.platform = 'darwin') {
	const plan = await checkPlan(candidate(change), false, platform);
	const ids = plan.checks.map((check) => check.id).filter((id) => id.startsWith('ios-'));
	return { plan, ids: ids.sort() };
}

const swift = (...names: string[]) => [...names, 'tests'].sort().map((name) => `ios-swift:${name}`);
const vaultIds = ['ios-vault:tests', 'ios-vault:types'];

describe('shared check of iPhone Swift outside the Vault folder', () => {
	test.each([
		[`${app}/Remote/RemoteCache.swift`, swift('app', 'limits', 'native')],
		[`${app}/Account/HubAccountSession.swift`, swift('app', 'limits', 'native')],
		[`${app}/Notifications/PushAlert.swift`, swift('app', 'limits', 'native')],
		[`${app}/Sealed/SealedChain.swift`, swift('app', 'limits', 'sealed')],
		[`${app}/Remote/RemoteCrypto.swift`, swift('app', 'limits', 'native', 'vectors')],
		[`${app}/Account/HarnessAccountPlugin.swift`, swift('app', 'limits')],
		[`${app}/Remote/HarnessRemotePlugin.swift`, swift('app', 'limits')],
		[`${app}/HarnessViewController.swift`, swift('app', 'limits')],
		[`${app}/TrackerRefresh.swift`, swift('app', 'limits')],
		[`${app}/Vault/App/HarnessVaultPlugin.swift`, [...swift('app', 'limits'), ...vaultIds]],
		[`${checks}/Native/CacheChecks.swift`, swift('limits', 'native')],
		[`${checks}/Sealed/SealedVectors.swift`, swift('limits', 'sealed')],
		[`${checks}/SealedInterop/main.swift`, swift('limits', 'sealed')],
		[`${checks}/Vectors/main.swift`, swift('limits', 'vectors')]
	])('on a Mac, %s gets the checks that compile it', async (path, expected) => {
		const { plan, ids } = await planned({ files: [path] });
		expect(plan.reason).toBeUndefined();
		expect(plan.mode).toBe('focused');
		expect(ids).toEqual([...expected].sort());
		expect(plan.checks.some((check) => check.browser)).toBe(false);
	});
});

describe('how those checks sit beside the Vault checks', () => {
	test('the file that the Vault also compiles runs the Vault checks too', async () => {
		const { plan, ids } = await planned({ files: [`${app}/Remote/RemoteCoding.swift`] });
		expect(plan.mode).toBe('focused');
		expect(ids).toEqual(
			[...swift('app', 'limits', 'native', 'sealed', 'vectors'), ...vaultIds].sort()
		);
	});

	test('a Vault change alone runs no second compile of the app', async () => {
		const { ids } = await planned({ files: [`${app}/Vault/Core/BrokerClient.swift`] });
		expect(ids).toEqual([...swift('limits'), ...vaultIds]);
	});
});

describe('what stays blocked or needs the project', () => {
	test('off a Mac the change stays blocked instead of passing unchecked', async () => {
		const { plan } = await planned({ files: [`${app}/Remote/RemoteCache.swift`] }, 'linux');
		expect(plan.mode).toBe('unknown');
		expect(plan.reason).toContain('macOS');
	});

	test('an app file that the Xcode project does not list stays blocked', async () => {
		const path = `${app}/Remote/Forgotten.swift`;
		const { plan } = await planned({ files: [path], unlisted: [path] });
		expect(plan.mode).toBe('unknown');
		expect(plan.reason).toContain(`unclassified-change: file:${path}`);
	});

	test('a project change that only lists Swift files builds the app', async () => {
		const { plan, ids } = await planned({
			files: [],
			project: [listed('Old.swift'), listed('Old.swift') + listed('New.swift')]
		});
		expect(plan.mode).toBe('focused');
		expect(ids).toEqual(swift('app', 'limits'));
	});

	test('a project change to signing stays blocked', async () => {
		const { plan } = await planned({
			files: [`${app}/TrackerRefresh.swift`],
			project: [
				`${listed('TrackerRefresh.swift')}DEVELOPMENT_TEAM = AAAA;\n`,
				`${listed('TrackerRefresh.swift')}DEVELOPMENT_TEAM = BBBB;\n`
			]
		});
		expect(plan.mode).toBe('unknown');
		expect(plan.reason).toContain(`unclassified-change: file:${iosProject}`);
	});
});
