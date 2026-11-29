import {
	mkdirSync,
	readFileSync,
	renameSync,
	symlinkSync,
	unlinkSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { trackerManagedHostLauncher } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import { trackerManagedToken } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedLaunchReceipt';
import type { TrackerHostStartRequest } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { managedFixtureBindings } from '../../support/trackerManagedProcessFixture';
import { withTempRepo } from '../../support/temporary';

const node = 'daniel-primary-mbp';
const client = { node, role: 'hub' as const, apiPort: 49281, syncPort: 49282 };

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
	{ repo, key }: TrackerHostStartRequest,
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

function launchInput(repo: string, runId: number, itemId: string): TrackerHostStartRequest {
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
