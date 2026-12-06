import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { trackerManagedHostLauncher } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import { managedFixtureBindings } from '../../support/trackerManagedProcessFixture';
import { withTempRepo } from '../../support/temporary';
import { seedManagedFixtureOrigin } from '../../support/trackerManagedGitFixture';

const mockAgy = `if (process.argv[2] === 'models') process.stdout.write('gemini-4-neon-low Gemini 4 Neon (Low)\\n');`;

/** MB2's `claude` tmux server cannot read the Keychain, so agy there reports signed out. */
test('a Gemini run on MB2 starts on the GUI-session tmux socket, as Claude runs do', () =>
	withTempRepo(async (repo) => {
		const { root } = repo;
		seedManagedFixtureOrigin(repo);
		const { config } = managedFixtureBindings(root);
		const agy = join(root, 'agy');
		writeFileSync(agy, `#!${process.execPath}\n${mockAgy}`, { mode: 0o700 });
		const node = 'harbor-mbp-2';
		const launcher = trackerManagedHostLauncher(
			{ ...config, native: { ...config.native, agy } },
			{ client: { node, role: 'spoke' as const, apiPort: 49282 }, platform: 'darwin' }
		);
		const input = {
			node,
			itemId: 'gemini0003',
			key: JSON.stringify(['gemini0003', 'mock-socket', 1]),
			runId: 1,
			repo: root,
			platform: 'macos',
			backend: 'native',
			brief: 'MOCK Gemini fixture. Do not use the network.',
			queuedAt: Date.now(),
			selection: { provider: 'gemini', model: 'gemini-4-neon', intelligence: 'low' }
		} as const;
		await expect(launcher.start(input, new AbortController().signal)).resolves.toMatchObject({
			status: 'started'
		});
		expect(readFileSync(join(root, 'launch-sockets'), 'utf8').trim()).toBe('tracker-claude-aqua');
	}));
