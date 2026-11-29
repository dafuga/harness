import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, vi } from 'vitest';
import { expect } from '../../verificationExpect';
import { withTempDir } from '../../support/temporary';
import { hour, start, worktreeNode } from '../../support/trackerWorktreeFixture';

type Node = ReturnType<typeof worktreeNode>;
type Attempt = ReturnType<Node['attempt']>;

const withNode = (use: (node: Node) => Promise<void>) =>
	withTempDir('hnt-reclaim-', async (root) => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		try {
			await use(worktreeNode(root));
		} finally {
			log.mockRestore();
		}
	});

function commit(attempt: Attempt, file: string) {
	attempt.write(file);
	attempt.git('add', file);
	attempt.git('commit', '-qm', `Add ${file}`);
}

test(
	'removes clean, published attempts and keeps unknown evidence',
	() =>
		withNode(async (node) => {
			const untouched = node.attempt('untouched');
			const pushed = node.attempt('pushed');
			pushed.git('switch', '-qc', 'feat/pushed');
			commit(pushed, 'pushed.txt');
			pushed.git('push', '-q', 'origin', 'feat/pushed');
			const evidence = node.attempt('evidence');
			writeFileSync(join(evidence.path, 'acceptance.webm'), 'evidence');
			const built = node.attempt('built');
			mkdirSync(join(built.worktree, 'dist'));
			built.write('dist/out.js');
			const shared = join(node.root, 'shared-modules');
			mkdirSync(shared);
			writeFileSync(join(shared, 'package.json'), '{}');
			symlinkSync(shared, join(built.worktree, 'node_modules'));
			await node.pass();
			for (const attempt of [untouched, pushed, built]) {
				expect(attempt.kept()).toBe(false);
				expect(existsSync(attempt.path)).toBe(false);
			}
			expect(evidence.kept()).toBe(true);
			expect(existsSync(join(evidence.path, 'acceptance.webm'))).toBe(true);
			expect(existsSync(join(shared, 'package.json'))).toBe(true);
			expect(node.git(node.source, 'worktree', 'list').split('\n')).toHaveLength(2);
			expect(node.git(node.source, 'branch', '--list', 'feat/pushed')).toContain('feat/pushed');
		}),
	60_000
);

test(
	'removes a squash-merged branch that was deleted on the remote',
	() =>
		withNode(async (node) => {
			const merged = node.attempt('squashed');
			merged.git('switch', '-qc', 'feat/squashed');
			commit(merged, 'first.txt');
			commit(merged, 'second.txt');
			node.git(node.source, 'merge', '-q', '--squash', 'feat/squashed');
			node.git(node.source, 'commit', '-qm', 'Squashed');
			node.git(node.source, 'push', '-q', 'origin', 'HEAD:main');
			await node.pass();
			expect(merged.kept()).toBe(false);
		}),
	60_000
);

test(
	'keeps every checkout that still holds work',
	() =>
		withNode(async (node) => {
			const kept: Record<string, Attempt> = {};
			const holding = (name: string, change: (attempt: Attempt) => void) => {
				kept[name] = node.attempt(name);
				change(kept[name]);
			};
			holding('untracked', (a) => a.write('new.txt'));
			holding('modified', (a) => a.write('app.txt', 'two\n'));
			holding('ignored secret file', (a) => a.write('.env'));
			holding('hidden edit', (a) => {
				a.git('update-index', '--assume-unchanged', 'app.txt');
				a.write('app.txt', 'hidden\n');
			});
			holding('unpushed commit', (a) => commit(a, 'local.txt'));
			holding('unpushed side branch', (a) => {
				a.git('switch', '-qc', 'feat/side');
				commit(a, 'side.txt');
				a.git('switch', '-q', '--detach', 'origin/main');
			});
			holding('detached commit left behind', (a) => {
				commit(a, 'orphan.txt');
				a.git('switch', '-q', '--detach', 'origin/main');
			});
			holding('branch deleted on the remote', (a) => {
				a.git('switch', '-qc', 'feat/deleted');
				commit(a, 'deleted.txt');
				a.git('push', '-q', 'origin', 'feat/deleted');
				// The server drops the branch; this clone keeps its tracking ref.
				node.git(node.remote, 'update-ref', '-d', 'refs/heads/feat/deleted');
			});
			holding('locked', (a) => node.git(node.source, 'worktree', 'lock', a.worktree));
			await node.pass();
			const survivors = Object.entries(kept).filter(([, attempt]) => attempt.kept());
			expect(survivors.map(([name]) => name)).toEqual(Object.keys(kept));
		}),
	60_000
);

test(
	'removes a checkout with an empty submodule but keeps one with files in it',
	() =>
		withNode(async (node) => {
			const head = node.git(node.source, 'rev-parse', 'HEAD');
			node.git(node.source, 'update-index', '--add', '--cacheinfo', `160000,${head},library`);
			node.git(node.source, 'commit', '-qm', 'Add submodule link');
			node.git(node.source, 'push', '-q', 'origin', 'HEAD:main');
			const empty = node.attempt('empty submodule');
			const filled = node.attempt('filled submodule');
			filled.write('library/local.txt');
			await node.pass();
			expect([empty.kept(), filled.kept()]).toEqual([false, true]);
		}),
	60_000
);

test(
	'keeps a checkout while the remote cannot be read',
	() =>
		withNode(async (node) => {
			const offline = node.attempt('offline');
			node.git(node.source, 'remote', 'set-url', 'origin', join(node.root, 'missing.git'));
			await node.pass();
			expect(offline.kept()).toBe(true);
		}),
	60_000
);

test(
	'waits for the grace period, the finished run and the closed session',
	() =>
		withNode(async (node) => {
			const recent = node.attempt('recent', { endedAt: start + 40 * hour, itemStatus: 'open' });
			const running = node.attempt('running', { state: 'running' });
			const open = node.attempt('open session');
			open.live();
			await node.pass();
			expect([recent, running, open].map((a) => a.kept())).toEqual([true, true, true]);
			open.close();
			node.setClock(start + 70 * hour);
			await node.pass();
			expect([recent, running, open].map((a) => a.kept())).toEqual([false, true, false]);
		}),
	60_000
);

test(
	'keeps a checkout an open item names or resumes from, until that item is done',
	() =>
		withNode(async (node) => {
			const named = node.attempt('named');
			const other = node.attempt('other', { itemStatus: 'open' });
			await node.note(
				other.itemId,
				`stopped: resume from: the ${named.token.slice(0, 8)} worktree`
			);
			await node.pass();
			expect(named.kept()).toBe(true);
			node.finishItem(other.itemId);
			await node.pass();
			expect(named.kept()).toBe(false);
		}),
	60_000
);

test(
	'works through a backlog without kept checkouts starving the rest',
	() =>
		withNode(async (node) => {
			const attempts = Array.from({ length: 23 }, (_, index) => node.attempt(`backlog ${index}`));
			const sorted = [...attempts].sort((a, b) => a.token.localeCompare(b.token));
			for (const attempt of sorted.slice(0, 20)) attempt.write('keep.txt');
			await node.pass();
			expect(sorted.filter((a) => !a.kept())).toHaveLength(0);
			await node.pass();
			expect(sorted.map((a) => a.kept())).toEqual(sorted.map((_, index) => index < 20));
		}),
	120_000
);
