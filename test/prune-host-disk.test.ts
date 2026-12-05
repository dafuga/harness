import { mkdirSync, writeFileSync, existsSync, utimesSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { pruneHostDisk } from '../scripts/prune-host-disk';
import { withTempDir } from './support/temporary';

function initRemoteRepo(root: string) {
	const remote = join(root, 'remote.git');
	const seed = join(root, 'seed');
	execFileSync('git', ['init', '--bare', remote]);
	execFileSync('git', ['init', '-b', 'main', seed]);
	execFileSync('git', ['-C', seed, 'config', 'user.email', 'test@example.invalid']);
	execFileSync('git', ['-C', seed, 'config', 'user.name', 'Test']);
	writeFileSync(join(seed, 'README.md'), 'hello\n');
	writeFileSync(
		join(seed, '.gitignore'),
		'node_modules/\n.svelte-kit/\nbuild/\ndist/\noutput/\n.cache/\n'
	);
	execFileSync('git', ['-C', seed, 'add', '.']);
	execFileSync('git', ['-C', seed, 'commit', '-m', 'init']);
	execFileSync('git', ['-C', seed, 'remote', 'add', 'origin', remote]);
	execFileSync('git', ['-C', seed, 'push', '-u', 'origin', 'main']);
	return { remote, seed };
}

function seedAttempt(
	attemptsDir: string,
	seed: string,
	hash: string,
	mode: 'clean' | 'dirty' | 'unpushed' | 'active' | 'referenced'
) {
	const wt = join(attemptsDir, hash, 'worktree');
	execFileSync('git', ['clone', seed, wt]);
	execFileSync('git', ['-C', wt, 'config', 'user.email', 'test@example.invalid']);
	execFileSync('git', ['-C', wt, 'config', 'user.name', 'Test']);
	mkdirSync(join(wt, 'node_modules', 'pkg'), { recursive: true });
	writeFileSync(join(wt, 'node_modules', 'pkg', 'index.js'), 'export {};\n');
	mkdirSync(join(wt, '.svelte-kit'), { recursive: true });
	writeFileSync(join(wt, '.svelte-kit', 'cache.json'), '{}');
	if (mode === 'dirty') {
		writeFileSync(join(wt, 'uncommitted.txt'), 'keep me\n');
	} else if (mode === 'unpushed') {
		writeFileSync(join(wt, 'local.txt'), 'local commit\n');
		execFileSync('git', ['-C', wt, 'add', 'local.txt']);
		execFileSync('git', ['-C', wt, 'commit', '-m', 'local only']);
	}
}

function seedReleases(releasesDir: string, now: number) {
	const releaseIds = ['rel1', 'rel2', 'rel3', 'rel4'];
	releaseIds.forEach((id, idx) => {
		const dir = join(releasesDir, id);
		mkdirSync(dir);
		writeFileSync(join(dir, 'harness'), 'bin');
		const mtime = new Date(now - (releaseIds.length - idx) * 3600_000);
		utimesSync(dir, mtime, mtime);
	});
	mkdirSync(join(releasesDir, 'rel0.held'));
}

function seedCodexDb(dbPath: string, nowMs: number) {
	const db = new DatabaseSync(dbPath);
	db.exec('PRAGMA auto_vacuum = INCREMENTAL;');
	db.exec(`
		CREATE TABLE thread_turns (thread_id TEXT, turn_id TEXT, started_at INTEGER, PRIMARY KEY (thread_id, turn_id));
		CREATE TABLE thread_items (thread_id TEXT, turn_id TEXT, item_id TEXT, created_at_ms INTEGER, item_json TEXT, PRIMARY KEY (thread_id, turn_id, item_id));
	`);
	const oldMs = nowMs - 30 * 86_400_000;
	const freshMs = nowMs - 2 * 86_400_000;
	const bigPayload = 'x'.repeat(32_000);
	for (let i = 0; i < 40; i++) {
		db.prepare('INSERT INTO thread_turns VALUES (?, ?, ?)').run(
			`old-thread-${i}`,
			`turn-${i}`,
			Math.floor(oldMs / 1000)
		);
		db.prepare('INSERT INTO thread_items VALUES (?, ?, ?, ?, ?)').run(
			`old-thread-${i}`,
			`turn-${i}`,
			`item-${i}`,
			oldMs,
			bigPayload
		);
	}
	db.prepare('INSERT INTO thread_turns VALUES (?, ?, ?)').run(
		'fresh-thread',
		'turn-1',
		Math.floor(freshMs / 1000)
	);
	db.prepare('INSERT INTO thread_items VALUES (?, ?, ?, ?, ?)').run(
		'fresh-thread',
		'turn-1',
		'item-1',
		freshMs,
		'fresh-payload'
	);
	db.close();
}

test('prunes eligible finished artifacts, clean remote worktrees, and old releases', () =>
	withTempDir('prune-host-disk-', async (root) => {
		const { seed } = initRemoteRepo(root);
		const attemptsDir = join(root, 'attempts');
		const releasesDir = join(root, 'releases');
		mkdirSync(attemptsDir, { recursive: true });
		mkdirSync(releasesDir, { recursive: true });
		const [cleanHash, dirtyHash, unpushedHash, activeHash, referencedHash] = [
			'a'.repeat(64),
			'b'.repeat(64),
			'c'.repeat(64),
			'd'.repeat(64),
			'e'.repeat(64)
		];
		for (const [hash, mode] of [
			[cleanHash, 'clean'],
			[dirtyHash, 'dirty'],
			[unpushedHash, 'unpushed'],
			[activeHash, 'active'],
			[referencedHash, 'referenced']
		] as const)
			seedAttempt(attemptsDir, seed, hash, mode);
		const now = Date.parse('2026-12-05T19:00:00Z');
		seedReleases(releasesDir, now);
		const base = {
			attemptsDir,
			releasesDir,
			activeAttemptKeys: new Set([activeHash]),
			protectedAttemptKeys: new Set([referencedHash]),
			activeReleaseNames: new Set(['rel1']),
			keepReleases: 2,
			now
		};
		const dry = await pruneHostDisk({ ...base, apply: false });
		expect(dry.reclaimedArtifacts).toContain(
			join(attemptsDir, cleanHash, 'worktree', 'node_modules')
		);
		expect(dry.reclaimedArtifacts).not.toContain(
			join(attemptsDir, activeHash, 'worktree', 'node_modules')
		);
		expect(dry.reclaimedWorktrees).toEqual([join(attemptsDir, cleanHash, 'worktree')]);
		expect(dry.reclaimedReleases).toEqual([join(releasesDir, 'rel2')]);
		expect(existsSync(join(attemptsDir, cleanHash, 'worktree'))).toBe(true);
		await pruneHostDisk({ ...base, apply: true });
		expect(existsSync(join(attemptsDir, cleanHash, 'worktree'))).toBe(false);
		expect(existsSync(join(attemptsDir, dirtyHash, 'worktree', 'uncommitted.txt'))).toBe(true);
		expect(existsSync(join(attemptsDir, dirtyHash, 'worktree', 'node_modules'))).toBe(false);
		expect(existsSync(join(attemptsDir, unpushedHash, 'worktree', 'local.txt'))).toBe(true);
		expect(existsSync(join(attemptsDir, activeHash, 'worktree', 'node_modules'))).toBe(true);
		expect(existsSync(join(attemptsDir, referencedHash, 'worktree', 'node_modules'))).toBe(true);
		expect(existsSync(join(releasesDir, 'rel2'))).toBe(false);
		expect(existsSync(join(releasesDir, 'rel0.held'))).toBe(true);
	}));

test('refuses Codex thread_history pruning while Codex is active and vacuums old rows when quiet', () =>
	withTempDir('prune-host-disk-', async (root) => {
		const dbPath = join(root, 'thread_history_1.sqlite');
		const now = Date.parse('2026-12-05T19:00:00Z');
		seedCodexDb(dbPath, now);
		const busy = await pruneHostDisk({
			codexDbPath: dbPath,
			codexRetentionDays: 14,
			codexQuiet: () => ({ quiet: false, reason: '4 active Codex processes' }),
			apply: true,
			now
		});
		expect(busy.codex.status).toBe('skipped-busy');
		const quiet = await pruneHostDisk({
			codexDbPath: dbPath,
			codexRetentionDays: 14,
			codexQuiet: () => ({ quiet: true }),
			apply: true,
			now
		});
		expect(quiet.codex).toMatchObject({
			status: 'pruned',
			deletedItems: 40,
			deletedTurns: 40
		});
		expect(quiet.codex.afterBytes!).toBeLessThan(quiet.codex.beforeBytes!);
		const db = new DatabaseSync(dbPath, { readOnly: true });
		expect((db.prepare('SELECT count(*) AS n FROM thread_items').get() as { n: number }).n).toBe(1);
		db.close();
	}));
