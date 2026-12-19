import { setImmediate } from 'node:timers';
import {
	chmodSync,
	mkdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { trackerManagedHostLauncher } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import type { TrackerHostStartRequest } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { managedFixtureBindings } from '../../support/trackerManagedProcessFixture';
import { providerProgram } from '../../support/trackerManagedProviderProgram';
import { withTempRepo } from '../../support/temporary';
import { seedManagedFixtureOrigin } from '../../support/trackerManagedGitFixture';

const node = 'daniel-primary-mbp';
const signal = new AbortController().signal;
const client = { node, role: 'hub' as const, apiPort: 49281, syncPort: 49282 };

test(
	'a launcher built before an activation gives later sessions the repointed Harness executable',
	{ timeout: 30_000 },
	() =>
		withTempRepo(async (repo) => {
			const { root } = repo;
			seedManagedFixtureOrigin(repo);
			const paths = managedFixtureBindings(root);
			const tools = join(root, 'tools');
			mkdirSync(tools, { mode: 0o700 });
			const previous = installRelease(root, 'release-previous');
			const next = installRelease(root, 'release-next');
			pointTool(tools, previous);
			const launcher = trackerManagedHostLauncher(
				{ ...paths.config, trackerBinDirectory: tools },
				{ client, platform: 'darwin' }
			);
			vi.stubEnv('HOME', paths.profiles.accountHome);
			try {
				await launcher.start(launchInput(root, 1, 'abc123def4'), signal);
				pointTool(tools, next);
				await launcher.start(launchInput(root, 2, 'def123abc4'), signal);
			} finally {
				vi.unstubAllEnvs();
			}
			const handedOut = readFileSync(join(paths.profiles.native, 'invoked.ndjson'), 'utf8')
				.trim()
				.split('\n')
				.map((line) => JSON.parse(line).harnessExecutable);
			const activeTool = join(realpathSync(tools), 'harness');
			expect(handedOut).toEqual([activeTool, activeTool]);
			expect(realpathSync(activeTool)).toBe(next);
		})
);

function installRelease(root: string, name: string): string {
	const directory = join(root, name);
	mkdirSync(directory, { mode: 0o700 });
	const executable = join(directory, 'harness');
	writeFileSync(executable, `#!${process.execPath}\n${providerProgram}`);
	chmodSync(executable, 0o700);
	return realpathSync(executable);
}

/** Repoints the tool link the way an activation does: one atomic rename. */
function pointTool(tools: string, executable: string) {
	const staged = join(tools, 'harness.next');
	symlinkSync(executable, staged);
	renameSync(staged, join(tools, 'harness'));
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

test('receipt inventory yields to cancellation even when every session is missing', () =>
	withTempRepo(async ({ root }) => {
		const paths = managedFixtureBindings(root);
		const launcher = trackerManagedHostLauncher(paths.config, { client, platform: 'darwin' });
		const controller = new AbortController();
		const keys = Array.from({ length: 256 }, (_, i) => String(i));
		setImmediate(() => controller.abort());
		await expect(launcher.inspect({ node, keys }, controller.signal)).rejects.toMatchObject({
			name: 'AbortError'
		});
	}));
