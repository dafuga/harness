import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { trackerManagedHostLauncher } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import { managedFixtureBindings } from '../../support/trackerManagedProcessFixture';
import { withTempRepo } from '../../support/temporary';

const node = 'daniel-primary-mbp';
const signal = new AbortController().signal;

const killedProbe = "if (process.argv[2] === 'models') process.kill(process.pid, 'SIGKILL');";

/** MOCK Antigravity: `agy models` runs `probe`; by default it dies before it completes, as under hub load. */
function launcherWithUnfinishedProbe(
	root: string,
	agyModels?: () => readonly string[] | undefined,
	{ probe = killedProbe, freeDiskGB }: { probe?: string; freeDiskGB?: () => number } = {}
) {
	const { config } = managedFixtureBindings(root);
	const agy = join(root, 'agy');
	writeFileSync(agy, `#!${process.execPath}\n${probe}\n`, { mode: 0o700 });
	const client = { node, role: 'hub' as const, apiPort: 49281 };
	return trackerManagedHostLauncher(
		{ ...config, native: { ...config.native, agy } },
		{ client, platform: 'darwin', agyModels, freeDiskGB }
	);
}

function geminiStart(root: string, runId: number) {
	const itemId = 'gemprobe01';
	return {
		node,
		itemId,
		key: JSON.stringify([itemId, 'mock-gemini', runId]),
		runId,
		repo: root,
		platform: 'macos',
		backend: 'native',
		brief: 'MOCK Gemini probe fixture. Do not use the network.',
		queuedAt: Date.now(),
		selection: { provider: 'gemini', model: 'gemini-4-hydrogen', intelligence: 'low' }
	} as const;
}

test('an unfinished agy models probe leaves the launch pending instead of host-declined', () =>
	withTempRepo(async ({ root, git }) => {
		git('commit', '--allow-empty', '-m', 'Gemini probe fixture source');
		const launcher = launcherWithUnfinishedProbe(root);
		const input = geminiStart(root, 1);
		await expect(launcher.start(input, signal)).rejects.toThrow(
			'Antigravity model check did not finish'
		);
		await expect(launcher.inspect({ node, keys: [input.key] }, signal)).resolves.toEqual([]);
	}));

test('a fresh once-a-minute model listing launches without probing agy again', () =>
	withTempRepo(async ({ root, git }) => {
		git('commit', '--allow-empty', '-m', 'Gemini listing fixture source');
		const launcher = launcherWithUnfinishedProbe(root, () => ['gemini-4-hydrogen-low']);
		const input = geminiStart(root, 2);
		await expect(launcher.start(input, signal)).resolves.toMatchObject({
			status: 'started',
			session: { key: input.key, itemId: input.itemId }
		});
	}));

test('an unfinished claude auth status probe leaves the launch pending instead of unverified', () =>
	withTempRepo(async ({ root, git }) => {
		git('commit', '--allow-empty', '-m', 'Claude probe fixture source');
		const { config } = managedFixtureBindings(root);
		const claude = join(root, 'claude-killed');
		writeFileSync(
			claude,
			`#!${process.execPath}\nif (process.argv[2] === 'auth') process.kill(process.pid, 'SIGKILL');\n`,
			{ mode: 0o700 }
		);
		const client = { node, role: 'hub' as const, apiPort: 49281 };
		const launcher = trackerManagedHostLauncher(
			{ ...config, native: { ...config.native, claude } },
			{ client, platform: 'darwin' }
		);
		const input = {
			...geminiStart(root, 3),
			selection: { provider: 'claude', model: 'claude-sonnet-4-6', intelligence: 'high' }
		} as const;
		await expect(launcher.start(input, signal)).rejects.toThrow(
			'Claude Code sign-in check did not finish'
		);
		await expect(launcher.inspect({ node, keys: [input.key] }, signal)).resolves.toEqual([]);
	}));

const decline = (probe: string, freeDiskGB = 120) => ({ probe, freeDiskGB: () => freeDiskGB });

test.each([
	[
		'a completed listing without the model names the model',
		decline("console.log('gemini-4-neon-low  Gemini 4 Neon')"),
		'Antigravity on this host does not list gemini-4-hydrogen-low'
	],
	[
		'a signed-out Antigravity says it is signed out',
		decline("console.error('Not signed in. Run agy login.'); process.exit(1)"),
		'Antigravity is signed out on this host'
	],
	[
		'a failed check under the disk hold names the disk',
		decline("console.error('write failed'); process.exit(2)", 12.34),
		'Antigravity model check failed with exit 2 while only 12.3 GB disk is free'
	]
])('%s', (_name, options, detail) =>
	withTempRepo(async ({ root, git }) => {
		git('commit', '--allow-empty', '-m', 'Gemini decline fixture source');
		const launcher = launcherWithUnfinishedProbe(root, undefined, options);
		await expect(launcher.start(geminiStart(root, 4), signal)).resolves.toEqual({
			status: 'rejected',
			detail
		});
	})
);

test('an unfinished agy models probe under the disk hold names the disk', () =>
	withTempRepo(async ({ root, git }) => {
		git('commit', '--allow-empty', '-m', 'Gemini disk fixture source');
		const launcher = launcherWithUnfinishedProbe(root, undefined, decline(killedProbe, 8));
		await expect(launcher.start(geminiStart(root, 5), signal)).rejects.toThrow(
			'Antigravity model check did not finish while only 8.0 GB disk is free'
		);
	}));
