import {
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { trackerManagedHostLauncher } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import type { TrackerHostStartRequest } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { managedFixtureBindings } from '../../support/trackerManagedProcessFixture';
import { withTempRepo } from '../../support/temporary';

const node = 'daniel-primary-mbp';
const client = { node, role: 'hub' as const, apiPort: 49281, syncPort: 49282 };

test(
	'a provider updated after the launcher was built runs in the next session',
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
			await launcher.start(launchInput(root, 2, 'def123abc4'), signal);
			expect(readFileSync(log, 'utf8')).toBe('1.0.0\n1.0.1\n');
		})
);

test(
	'trusts only the private Codex worktree and rejects a directory-trust screen',
	{ timeout: 30_000 },
	() =>
		withTempRepo(async ({ root, git }) => {
			git('commit', '--allow-empty', '-m', 'Fixture source');
			const paths = managedFixtureBindings(root);
			const launcher = trackerManagedHostLauncher(paths.config, { client, platform: 'darwin' });
			const screen = join(root, 'codex-startup-fixture');
			const signal = new AbortController().signal;
			writeFileSync(screen, 'Welcome\n\n› \n\n100% context left\n');
			const owned = launchInput(root, 1, 'abc123def4');
			expect((await launcher.start(owned, signal)).status).toBe('started');
			writeFileSync(screen, 'Trust this directory?\n\n› 1. Trust and continue\n  2. Quit\n');
			const inPlace = { ...launchInput(root, 2, 'def123abc4'), worktree: false };
			expect(await launcher.start(inPlace, signal)).toMatchObject({
				status: 'rejected',
				reason: 'codex-startup-prompt'
			});
			expect(await launcher.inspect({ node, keys: [inPlace.key] }, signal)).toEqual([
				expect.objectContaining({ startupFailure: 'codex-startup-prompt' })
			]);
			const log = readFileSync(join(paths.profiles.native, 'invoked.ndjson'), 'utf8')
				.trim()
				.split('\n');
			const [worktree, original] = log.map(
				(line) => JSON.parse(line) as { argv: string[]; cwd: string }
			);
			expect(worktree.argv).toContain(
				`projects={${JSON.stringify(worktree.cwd)}={trust_level="trusted"}}`
			);
			expect(worktree.cwd).toMatch(/\/effects\/[a-f0-9]{64}\/worktree$/);
			expect(original.argv.some((arg) => arg.startsWith('projects='))).toBe(false);
			expect(existsSync(join(root, 'trust-keys'))).toBe(false);
		})
);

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
