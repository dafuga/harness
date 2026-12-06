import {
	mkdirSync,
	readFileSync,
	renameSync,
	symlinkSync,
	unlinkSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import * as hostCommand from '../../../src/adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand';
import {
	trackerManagedProviderCommand,
	trackerManagedProviderEnvironment
} from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedProviderCommands';
import { trackerManagedHostLauncher } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import { trackerManagedToken } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedLaunchReceipt';
import type { TrackerHostStartRequest } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { managedFixtureBindings } from '../../support/trackerManagedProcessFixture';
import { withTempRepo } from '../../support/temporary';

const node = 'daniel-primary-mbp';
const client = { node, role: 'hub' as const, apiPort: 49281, syncPort: 49282 };

test('Linux Claude launches use the launch account home when sudo supplied a root home', async () => {
	vi.stubEnv('HOME', '/root');
	vi.stubEnv('CLAUDE_CONFIG_DIR', '/root/.claude');
	const account = vi.spyOn(hostCommand, 'runTrackerHostCommand').mockResolvedValue({
		code: 0,
		stdout: 'harness:x:1001:1001::/home/harness:/bin/bash\n',
		stderr: ''
	});
	try {
		const command = await trackerManagedProviderCommand(
			{ native: { codex: '/bin/codex', claude: '/bin/claude', profile: '/profile' } },
			{
				...launchInput('/fixture', 1, 'abc123def4'),
				node: 'dcnuc3',
				platform: 'linux',
				selection: { provider: 'claude', model: 'haiku', intelligence: 'low' }
			},
			'/fixture/brief.md',
			'linux'
		);
		expect(command).toMatchObject({ home: '/home/harness', username: 'harness' });
		expect(trackerManagedProviderEnvironment('/bin', command!)).toMatchObject({
			HOME: '/home/harness',
			USER: 'harness'
		});
		expect(trackerManagedProviderEnvironment('/bin', command!)).not.toHaveProperty(
			'CLAUDE_CONFIG_DIR'
		);
	} finally {
		account.mockRestore();
		vi.unstubAllEnvs();
	}
});

test(
	'a managed provider is refreshed on launch and reconciled after its pane dies or disappears',
	{ timeout: 30_000 },
	() =>
		withTempRepo(async ({ root, git }) => {
			git('commit', '--allow-empty', '-m', 'Fixture source');
			const paths = managedFixtureBindings(root);
			const log = join(root, 'versions');
			const codex = join(root, 'codex-link');
			const [previous, next] = ['1.0.0', '1.0.1'].map((v) => installVersion(root, v, log));
			pointLink(codex, previous);
			const config = { ...paths.config, native: { ...paths.config.native, codex } };
			const launcher = trackerManagedHostLauncher(config, { client, platform: 'darwin' });
			const signal = new AbortController().signal;
			await launcher.start(launchInput(root, 1, 'abc123def4'), signal);
			pointLink(codex, next);
			const latest = launchInput(root, 2, 'def123abc4');
			await launcher.start(latest, signal);
			expect(readFileSync(log, 'utf8')).toBe('1.0.0\n1.0.1\n');
			await verifyLostProvider(launcher, latest, paths.config.stateDirectory, signal);
		})
);

async function verifyLostProvider(
	launcher: ReturnType<typeof trackerManagedHostLauncher>,
	{ repo, key }: Extract<TrackerHostStartRequest, { repo: string }>,
	attempts: string,
	signal: AbortSignal
) {
	const token = trackerManagedToken(node, key);
	// A killed worker may leave its start receipt and tmux ownership marker but no exit receipt.
	unlinkSync(join(attempts, token, 'exit'));
	const probe = join(repo, 'tmux-presence');
	const panes = join(repo, 'tmux-pane-status');
	writeFileSync(probe, `HARNESS_TRACKER_ATTEMPT=${token}\n`);
	const inspect = () => launcher.inspect({ node, keys: [key] }, signal);
	writeFileSync(panes, '1\n0\n');
	expect(await inspect()).toMatchObject([{ state: 'live' }]);
	writeFileSync(panes, '1\n');
	expect(await inspect()).toMatchObject([{ state: 'lost' }]);
	writeFileSync(panes, 'unreadable\n');
	expect(await inspect()).toEqual([]);
	unlinkSync(probe);
	expect(await inspect()).toMatchObject([{ state: 'lost' }]);
}

function installVersion(root: string, version: string, log: string): string {
	const directory = join(root, version);
	mkdirSync(directory, { mode: 0o700 });
	const executable = join(directory, 'codex');
	const record = `require('node:fs').appendFileSync(${JSON.stringify(log)}, '${version}\\n');`;
	writeFileSync(executable, `#!${process.execPath}\n${record}`, { mode: 0o700 });
	return executable;
}

/** Repoints a link the way an updater does: one atomic rename. */
function pointLink(link: string, target: string) {
	symlinkSync(target, `${link}.next`);
	renameSync(`${link}.next`, link);
}

function launchInput(
	repo: string,
	runId: number,
	itemId: string
): Extract<TrackerHostStartRequest, { repo: string }> {
	return {
		node,
		runId,
		itemId,
		backend: 'native',
		repo,
		brief: '# Fixture\n\n## Completion and worktree cleanup\nFirst run tracker done.',
		key: JSON.stringify([itemId, 'reserved-fixture', 1]),
		platform: 'macos',
		queuedAt: Date.now() - 1000,
		selection: { provider: 'codex', model: 'gpt-6.2-sol', intelligence: 'high' }
	};
}
