import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { trackerManagedHostLauncher } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import { trackerManagedToken } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedLaunchReceipt';
import { trackerLandingGit } from '../../../src/commands/projects-sessions/tracker-command/trackerLandingGit';
import { pruneHostDisk } from '../../../scripts/prune-host-disk';
import type { TrackerHostStartRequest } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { inPlaceLaunch, inPlaceRun } from '../../support/trackerInPlaceFixture';
import { managedFixtureBindings } from '../../support/trackerManagedProcessFixture';
import { seedManagedFixtureOrigin } from '../../support/trackerManagedGitFixture';
import { withTempRepo } from '../../support/temporary';

const node = 'daniel-primary-mbp';
const signal = new AbortController().signal;

test('no-repo launch creates no worktree and runs in an empty private folder', () =>
	withTempRepo(async (repo) => {
		const { root, git } = repo;
		seedManagedFixtureOrigin(repo);
		const { launcher, input, source, state } = inPlaceLaunch(root, { git: root });
		const noRepo = { ...input, checkout: { mode: 'none' as const } } as TrackerHostStartRequest;
		expect(await launcher.start(noRepo, AbortSignal.timeout(20_000))).toMatchObject({
			status: 'started'
		});
		const attemptDir = state();
		const workspace = join(attemptDir, 'workspace');
		expect(existsSync(join(attemptDir, 'worktree'))).toBe(false);
		expect(existsSync(workspace)).toBe(true);
		expect(readdirSync(workspace)).toEqual([]);
		expect(realpathSync(workspace)).not.toBe(realpathSync(source));
		expect(git('worktree', 'list').split('\n')).toHaveLength(1);
		const brief = readFileSync(join(attemptDir, 'brief.md'), 'utf8');
		expect(brief).toContain(workspace);
		expect(brief).toContain('no repository checkout');
		expect(brief).not.toContain('private git worktree');
		// Verify runs in the private workspace.
		const check = await launcher.verify!(inPlaceRun(input), 'pwd -P', AbortSignal.timeout(20_000));
		expect(check).toEqual({ code: 0, output: `${realpathSync(workspace)}\n` });
		// Cleanup reclaims the finished no-worktree workspace while protecting active attempts.
		const activeReport = await pruneHostDisk({
			attemptsDir: join(attemptDir, '..'),
			activeAttemptKeys: new Set([trackerManagedToken(node, input.key)]),
			apply: true
		});
		expect(activeReport.reclaimedWorktrees).toEqual([]);
		expect(existsSync(workspace)).toBe(true);
		const finishedReport = await pruneHostDisk({
			attemptsDir: join(attemptDir, '..'),
			activeAttemptKeys: new Set(),
			apply: true
		});
		expect(finishedReport.reclaimedWorktrees).toEqual([workspace]);
		expect(existsSync(workspace)).toBe(false);
	}));

test('no-repo attempt resumes in its own empty workspace without creating a worktree', () =>
	withTempRepo(async (repo) => {
		const { root, git } = repo;
		seedManagedFixtureOrigin(repo);
		const { config, profiles } = managedFixtureBindings(root);
		const client = { node, role: 'hub' as const, apiPort: 49281, syncPort: 49282 };
		const launcher = trackerManagedHostLauncher(config, { client, platform: 'darwin' });
		const makeRequest = (
			runId: number,
			resume?: TrackerHostStartRequest['resume']
		): TrackerHostStartRequest => ({
			node,
			runId,
			itemId: 'norepo1234',
			backend: 'native',
			repo: root,
			platform: 'macos',
			brief: '# No-repo resume\n',
			key: JSON.stringify(['norepo1234', 'token-' + runId, 1]),
			queuedAt: Date.now() - 1000,
			selection: { provider: 'claude', model: 'claude-sonnet-5-5', intelligence: 'high' },
			checkout: { mode: 'none' },
			...(resume && { resume })
		});
		const last = () =>
			JSON.parse(
				readFileSync(join(profiles.accountHome, 'invoked.ndjson'), 'utf8')
					.trim()
					.split('\n')
					.at(-1)!
			) as { argv: string[]; cwd: string };
		vi.stubEnv('HOME', profiles.accountHome);
		try {
			const first = makeRequest(1);
			await launcher.start(first, signal);
			const crashed = last();
			expect(crashed.cwd.endsWith('/workspace')).toBe(true);
			const second = makeRequest(2, { key: first.key });
			await launcher.start(second, signal);
			expect(last().cwd).toBe(crashed.cwd);
			expect(last().argv).toContain('--resume');
			expect(git('worktree', 'list').split('\n')).toHaveLength(1);
		} finally {
			vi.unstubAllEnvs();
		}
	}));

test('sparse launch checks out only requested paths and refuses landing with a clear message', () =>
	withTempRepo(async (repo) => {
		const { root, git } = repo;
		mkdirSync(join(root, 'docs'), { recursive: true });
		mkdirSync(join(root, 'scripts'), { recursive: true });
		mkdirSync(join(root, 'other'), { recursive: true });
		writeFileSync(join(root, 'root.txt'), 'root\n');
		writeFileSync(join(root, 'docs', 'guide.md'), 'guide\n');
		writeFileSync(join(root, 'scripts', 'only.txt'), 'only\n');
		writeFileSync(join(root, 'other', 'excluded.txt'), 'excluded\n');
		git('add', '.');
		git('commit', '-m', 'Add tree');
		seedManagedFixtureOrigin(repo);

		const { launcher, input, state } = inPlaceLaunch(root, { git: root });
		const sparse = {
			...input,
			checkout: { mode: 'sparse' as const, paths: ['docs', 'scripts/only.txt'] }
		} as TrackerHostStartRequest;
		expect(await launcher.start(sparse, AbortSignal.timeout(20_000))).toMatchObject({
			status: 'started'
		});
		const worktree = join(state(), 'worktree');
		expect(existsSync(join(worktree, 'docs', 'guide.md'))).toBe(true);
		expect(existsSync(join(worktree, 'scripts', 'only.txt'))).toBe(true);
		expect(existsSync(join(worktree, 'other', 'excluded.txt'))).toBe(false);
		expect(existsSync(join(worktree, 'root.txt'))).toBe(false);

		git('-C', worktree, 'switch', '-c', 'feat/sparse-test');
		await expect(trackerLandingGit(worktree, signal).checkout()).rejects.toThrow(
			/sparse checkout/i
		);
	}));
