import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { trackerManagedToken } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedLaunchReceipt';
import { trackerRunSchema } from '../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { composeTrackerWorktreeReclaim } from '../../src/services/projects-sessions/tracker-native-runtime-service/composeTrackerWorktreeReclaim';

const node = 'fixture-node';
export const hour = 3_600_000;
export const start = Date.parse('2026-07-01T10:00:00Z');

/** A node with real Git remotes, attempt directories and a tmux that reports chosen sessions. */
export function worktreeNode(directory: string) {
	const root = realpathSync(directory);
	const repositories = fixtureRepositories(root);
	const state = join(root, 'attempts');
	mkdirSync(state, { mode: 0o700 });
	const tmux = join(root, 'tmux');
	writeFileSync(
		tmux,
		`#!/bin/sh\n[ -e "${root}/live$5" ] && exit 0\necho "can't find session: $5" >&2\nexit 1\n`,
		{ mode: 0o700 }
	);
	let at = start + 48 * hour;
	const database = new DatabaseSync(':memory:');
	const runtime = new TrackerNativeRuntimeService(database, { node, role: 'hub', now: () => at });
	database.exec(trackerRunSchema);
	const sweep = composeTrackerWorktreeReclaim(runtime.store, {
		node,
		role: 'hub',
		now: () => at,
		hostEffects: {
			launch: {
				managed: { tmux, stateDirectory: state, trackerBinDirectory: root },
				repositories: { fixture: { repo: repositories.source, platform: 'macos' } }
			}
		}
	})!;
	const context = { root, state, database, runtime, repositories };
	let runs = 0;
	return {
		...repositories,
		database,
		/** One finished run with a checkout, on its own open item unless the item is done. */
		attempt: (name: string, options: AttemptOptions = {}) =>
			fixtureAttempt(context, { id: ++runs, name }, options),
		async note(itemId: string, text: string) {
			const response = await runtime.items.handle(
				new Request(`http://tracker.test/items/${itemId}/note`, {
					method: 'POST',
					body: JSON.stringify({ text, by: 'operator' })
				})
			);
			if (!response.ok) throw new Error(`note refused: ${response.status}`);
		},
		finishItem: (itemId: string) =>
			runtime.store.appendLocal({ itemId, fields: { status: 'done' } }),
		/** Each pass is throttled, so the clock moves past the interval first. */
		async pass() {
			at += hour;
			await sweep(AbortSignal.timeout(60_000));
		},
		setClock: (value: number) => (at = value)
	};
}

function fixtureAttempt(
	{ root, state, database, runtime, repositories }: AttemptContext,
	{ id, name }: { id: number; name: string },
	options: AttemptOptions
) {
	const itemId = `wt${String(id).padStart(4, '0')}`;
	runtime.store.appendLocal({
		itemId,
		fields: { title: name, status: options.itemStatus ?? 'done' }
	});
	insertRun(database, { id, itemId, state: 'finished', endedAt: start + hour, ...options });
	const key = JSON.stringify([itemId, 'token', 1]);
	const token = trackerManagedToken(node, key);
	const path = join(state, token);
	mkdirSync(path, { mode: 0o700 });
	const tmuxName = `auto-${itemId}-r${id}`;
	const receipt = { node, runId: id, itemId, key, token, tmux: tmuxName, issuedAt: start };
	writeFileSync(join(path, 'receipt.json'), JSON.stringify(receipt), { mode: 0o600 });
	const worktree = join(path, 'worktree');
	repositories.git(repositories.source, 'worktree', 'add', '-q', '--detach', worktree);
	return {
		itemId,
		token,
		path,
		worktree,
		kept: () => existsSync(worktree),
		live: () => writeFileSync(join(root, `live=${tmuxName}`), ''),
		close: () => rmSync(join(root, `live=${tmuxName}`)),
		git: (...args: string[]) => repositories.git(worktree, ...args),
		write: (file: string, text = 'work\n') => writeFileSync(join(worktree, file), text)
	};
}

interface AttemptContext {
	root: string;
	state: string;
	database: DatabaseSync;
	runtime: TrackerNativeRuntimeService;
	repositories: ReturnType<typeof fixtureRepositories>;
}

interface AttemptOptions {
	itemStatus?: 'open' | 'done';
	state?: string;
	endedAt?: number;
}

function insertRun(
	database: DatabaseSync,
	{ id, itemId, state, endedAt }: { id: number; itemId: string; state: string; endedAt: number }
) {
	database
		.prepare(
			`INSERT INTO runs(id, item_id, auto_token, attempt, rung, cli, model, state, queued_at,
			started_at, ended_at) VALUES (?, ?, 'token', 1, 'sonnet', 'claude', 'fixture', ?, ?, ?, ?)`
		)
		.run(id, itemId, state, start, start, endedAt);
}

function fixtureRepositories(root: string) {
	const git = (cwd: string, ...args: string[]) =>
		execFileSync('/usr/bin/git', args, {
			cwd,
			encoding: 'utf8',
			stdio: 'pipe',
			env: {
				PATH: '/usr/bin:/bin',
				HOME: root,
				GIT_AUTHOR_NAME: 'Harness Fixture',
				GIT_AUTHOR_EMAIL: 'harness-fixture@example.invalid',
				GIT_COMMITTER_NAME: 'Harness Fixture',
				GIT_COMMITTER_EMAIL: 'harness-fixture@example.invalid'
			}
		}).trim();
	const remote = join(root, 'remote.git');
	const source = join(root, 'source');
	git(root, 'init', '-q', '--bare', '-b', 'main', remote);
	git(root, 'clone', '-q', remote, source);
	writeFileSync(join(source, '.gitignore'), 'node_modules\n.env\ndist/\n');
	writeFileSync(join(source, 'app.txt'), 'one\n');
	git(source, 'add', '.');
	git(source, 'commit', '-qm', 'Fixture source');
	git(source, 'push', '-q', 'origin', 'HEAD:main');
	return { root, remote, source, git };
}
