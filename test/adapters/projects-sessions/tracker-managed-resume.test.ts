import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { trackerManagedHostLauncher } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import { trackerManagedClaudeUsage } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedClaudeUsage';
import { trackerManagedResume } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedResume';
import { trackerManagedToken } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedLaunchReceipt';
import { trackerClaudeSessionId } from '../../../src/utils/projects-sessions/trackerClaudeSessionId';
import type { TrackerHostStartRequest } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import type { TrackerRunReceipt } from '../../../src/services/agents-providers/TrackerDispatcherService.types';
import { managedFixtureBindings } from '../../support/trackerManagedProcessFixture';
import { withTempRepo } from '../../support/temporary';
import { seedManagedFixtureOrigin } from '../../support/trackerManagedGitFixture';

const node = 'daniel-primary-mbp';
const itemId = 'resume1234';
const signal = new AbortController().signal;

function request(
	repo: string,
	runId: number,
	resume?: TrackerHostStartRequest['resume']
): TrackerHostStartRequest {
	return {
		node,
		runId,
		itemId,
		backend: 'native',
		repo,
		platform: 'macos',
		brief: '# Resume fixture\n',
		key: JSON.stringify([itemId, 'token-' + runId, 1]),
		queuedAt: Date.now() - 1000,
		selection: { provider: 'claude', model: 'claude-sonnet-5-5', intelligence: 'high' },
		...(resume && { resume })
	};
}

function fixture(root: string) {
	const { config, profiles } = managedFixtureBindings(root);
	const client = { node, role: 'hub' as const, apiPort: 49281, syncPort: 49282 };
	const launcher = trackerManagedHostLauncher(config, { client, platform: 'darwin' });
	const attempt = (input: TrackerHostStartRequest) =>
		join(config.stateDirectory, trackerManagedToken(node, input.key));
	const last = () =>
		JSON.parse(
			readFileSync(join(profiles.accountHome, 'invoked.ndjson'), 'utf8').trim().split('\n').at(-1)!
		) as { argv: string[]; cwd: string; brief: string };
	const projects = join(profiles.accountHome, '.claude', 'projects');
	return { launcher, attempt, last, projects, home: profiles.accountHome };
}

const session = (input: TrackerHostStartRequest) =>
	trackerClaudeSessionId(trackerManagedToken(node, input.key))!;

test('a restarted Claude attempt resumes the crashed conversation in the same checkout', () =>
	withTempRepo(async (repo) => {
		const { root } = repo;
		seedManagedFixtureOrigin(repo);
		const { launcher, attempt, last, home } = fixture(root);
		vi.stubEnv('HOME', home);
		try {
			const first = request(root, 1);
			await launcher.start(first, signal);
			const crashed = last();
			const second = request(root, 2, { key: first.key });
			await launcher.start(second, signal);
			const { argv, cwd, brief } = last();
			expect(cwd).toBe(crashed.cwd);
			expect(argv.slice(0, 3)).toEqual(['--resume', session(first), '--fork-session']);
			expect(argv[argv.indexOf('--session-id') + 1]).toBe(session(second));
			const settings = JSON.parse(argv[argv.indexOf('--settings') + 1]);
			expect(Number(settings.env.CLAUDE_CODE_RESUME_TOKEN_THRESHOLD)).toBeGreaterThan(1e8);
			expect(Number(settings.env.CLAUDE_CODE_RESUME_THRESHOLD_MINUTES)).toBeGreaterThan(1e8);
			expect(settings.availableModels).toContain('opus');
			expect(argv.at(-1)).toContain('Tracker restarted this session');
			expect(argv.at(-1)).toContain(join(attempt(second), 'brief.md'));
			expect(argv.at(-1)).toContain('Your tracker item is ' + itemId);
			expect(brief).toContain('Keep its branch and uncommitted changes');
			expect(readFileSync(join(attempt(second), 'working-directory'), 'utf8')).toBe(cwd);
			// A second crash resumes the resumed conversation, still in the first checkout.
			const third = request(root, 3, { key: second.key });
			await launcher.start(third, signal);
			expect(last().argv.slice(0, 2)).toEqual(['--resume', session(second)]);
			expect(last().cwd).toBe(crashed.cwd);
		} finally {
			vi.unstubAllEnvs();
		}
	}));

test('a missing transcript, checkout or matching attempt falls back to a fresh session', () =>
	withTempRepo(async (repo) => {
		const { root } = repo;
		seedManagedFixtureOrigin(repo);
		const { launcher, attempt, last, projects, home } = fixture(root);
		vi.stubEnv('HOME', home);
		const fresh = async (input: TrackerHostStartRequest) => {
			await launcher.start(input, signal);
			expect(last().argv).not.toContain('--resume');
			expect(last().cwd.endsWith(join(trackerManagedToken(node, input.key), 'worktree'))).toBe(
				true
			);
		};
		try {
			const first = request(root, 1);
			await launcher.start(first, signal);
			// Only Claude and Codex conversations resume; Gemini always starts fresh.
			writeFileSync(join(attempt(first), 'provider-session'), 'recorded', { mode: 0o600 });
			const { selection, ...rest } = request(root, 7, { key: first.key });
			const gemini = { ...rest, selection: { ...selection, provider: 'gemini' as const } };
			expect(await trackerManagedResume(dirname(attempt(first)), gemini, home)).toBeUndefined();
			await fresh(request(root, 2, { key: JSON.stringify([itemId, 'never-launched', 1]) }));
			await fresh({ ...request(root, 3, { key: first.key }), itemId: 'another123' });
			rmSync(projects, { recursive: true, force: true });
			await fresh(request(root, 4, { key: first.key }));
			const fifth = request(root, 5);
			await launcher.start(fifth, signal);
			rmSync(join(attempt(fifth), 'worktree'), { recursive: true, force: true });
			await fresh(request(root, 6, { key: fifth.key }));
		} finally {
			vi.unstubAllEnvs();
		}
	}));

test('a resumed Claude run is not charged for the history its fork copied', () =>
	withTempRepo(async ({ root }) => {
		const run = {
			node,
			item_id: itemId,
			auto_token: 'token-2',
			attempt: 1,
			cli: 'claude',
			queued_at: Date.parse('2026-11-30T03:00:00Z')
		} as TrackerRunReceipt;
		const attempt = trackerManagedToken(node, JSON.stringify([itemId, 'token-2', 1]));
		const project = join(root, 'projects', 'fixture');
		mkdirSync(project, { recursive: true });
		const line = (id: string, at: string, output: number) =>
			JSON.stringify({
				timestamp: at,
				message: {
					id,
					model: 'claude-sonnet-5-5',
					usage: { input_tokens: 1, output_tokens: output }
				}
			});
		writeFileSync(
			join(project, trackerClaudeSessionId(attempt) + '.jsonl'),
			[line('old', '2026-11-30T02:00:00Z', 900), line('new', '2026-11-30T03:05:00Z', 7)].join('\n'),
			{ mode: 0o600 }
		);
		const read = trackerManagedClaudeUsage(join(root, 'projects'));
		expect(await read({ ...run, session_id: attempt }, signal)).toMatchObject({ output_tokens: 7 });
	}));
