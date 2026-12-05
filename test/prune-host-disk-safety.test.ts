import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import {
	detectLocalCodexQuiet,
	discoverLiveSets,
	parseCliArgs,
	pruneHostDisk
} from '../scripts/prune-host-disk';
import { createTempDirectory } from './support/temporary';

const roots: string[] = [];

async function makeRoot() {
	const dir = await createTempDirectory('prune-host-disk-safety-');
	roots.push(dir);
	return dir;
}

function bunBinary() {
	const userBun = join(homedir(), '.bun/bin/bun');
	return existsSync(userBun) ? userBun : 'bun';
}

function initRepo(root: string) {
	const remote = join(root, 'remote.git');
	const wt = join(root, 'attempts', 'f'.repeat(64), 'worktree');
	execFileSync('git', ['init', '--bare', remote]);
	execFileSync('git', ['init', '-b', 'main', wt]);
	execFileSync('git', ['-C', wt, 'config', 'user.email', 'test@example.invalid']);
	execFileSync('git', ['-C', wt, 'config', 'user.name', 'Test']);
	writeFileSync(join(wt, 'README.md'), 'hello\n');
	execFileSync('git', ['-C', wt, 'add', 'README.md']);
	execFileSync('git', ['-C', wt, 'commit', '-m', 'init']);
	execFileSync('git', ['-C', wt, 'remote', 'add', 'origin', remote]);
	execFileSync('git', ['-C', wt, 'push', '-u', 'origin', 'main']);
	return { attemptsDir: join(root, 'attempts'), wt };
}

afterEach(() => {
	while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true });
});

test('loads and runs under bun without failing on node:sqlite', () => {
	const res = spawnSync(
		bunBinary(),
		[
			'-e',
			"import { pruneHostDisk } from './scripts/prune-host-disk.ts'; console.log(typeof pruneHostDisk);"
		],
		{ encoding: 'utf8' }
	);
	expect(res.status, res.stderr).toBe(0);
	expect(res.stdout.trim()).toBe('function');
});

test('skips clean remote worktrees that still have stashed changes', async () => {
	const root = await makeRoot();
	const { attemptsDir, wt } = initRepo(root);
	writeFileSync(join(wt, 'README.md'), 'stashed work\n');
	execFileSync('git', ['-C', wt, 'stash', 'push', '-m', 'wip']);

	const report = await pruneHostDisk({
		attemptsDir,
		activeAttemptKeys: new Set(),
		protectedAttemptKeys: new Set(),
		apply: true
	});
	expect(report.reclaimedWorktrees).toEqual([]);
	expect(report.skippedWorktrees).toEqual([{ path: wt, reason: expect.stringMatching(/stash/i) }]);
	expect(existsSync(wt)).toBe(true);
});

test('does not delete git-tracked dist or build directories inside dirty worktrees', async () => {
	const root = await makeRoot();
	const { attemptsDir, wt } = initRepo(root);
	mkdirSync(join(wt, 'dist'), { recursive: true });
	writeFileSync(join(wt, 'dist', 'tracked.js'), 'export const keep = true;\n');
	execFileSync('git', ['-C', wt, 'add', 'dist/tracked.js']);
	execFileSync('git', ['-C', wt, 'commit', '-m', 'track dist']);
	execFileSync('git', ['-C', wt, 'push', 'origin', 'main']);
	writeFileSync(join(wt, 'dirty.txt'), 'uncommitted\n');

	const report = await pruneHostDisk({
		attemptsDir,
		activeAttemptKeys: new Set(),
		protectedAttemptKeys: new Set(),
		apply: true
	});
	expect(report.reclaimedArtifacts).not.toContain(join(wt, 'dist'));
	expect(existsSync(join(wt, 'dist', 'tracked.js'))).toBe(true);
});

test('rejects invalid keepReleases and non-positive codexRetentionDays options', async () => {
	const root = await makeRoot();
	const releasesDir = join(root, 'releases');
	mkdirSync(join(releasesDir, 'rel1'), { recursive: true });
	const dbPath = join(root, 'thread_history_1.sqlite');
	writeFileSync(dbPath, '');

	await expect(
		pruneHostDisk({ releasesDir, keepReleases: Number.NaN, apply: true })
	).rejects.toThrow(/keepReleases/i);
	expect(existsSync(join(releasesDir, 'rel1'))).toBe(true);

	await expect(
		pruneHostDisk({
			codexDbPath: dbPath,
			codexRetentionDays: -5,
			codexQuiet: () => ({ quiet: true }),
			apply: true
		})
	).rejects.toThrow(/codexRetentionDays/i);
});

test('detectLocalCodexQuiet ignores --codex-retention-days self-args and plugin paths', () => {
	const ignoreList = [
		'51667 zsh -c bun scripts/prune-host-disk.ts --codex-retention-days 14',
		'89855 /Users/test/.codex/plugins/cache/openai/chrome/ChatGPT for Chrome'
	].join('\n');
	const quiet = detectLocalCodexQuiet('/tmp/none.sqlite', {
		selfPid: 99999,
		run: (cmd) => ({ ok: true, stdout: cmd === 'lsof' ? '' : ignoreList })
	});
	expect(quiet).toEqual({ quiet: true });

	const busy = detectLocalCodexQuiet('/tmp/none.sqlite', {
		selfPid: 99999,
		run: (cmd) => ({
			ok: true,
			stdout: cmd === 'lsof' ? '' : `${ignoreList}\n45257 /Users/test/.codex/bin/codex app-server`
		})
	});
	expect(busy).toEqual({ quiet: false, reason: '1 Codex-related process(es) active' });
});

test('parseCliArgs rejects invalid numeric flags and discoverLiveSets fails closed on tracker error', () => {
	expect(() => parseCliArgs(['--keep-releases', 'abc'])).toThrow(/Invalid value/);
	expect(() => parseCliArgs(['--keep-releases', '-1'])).toThrow(/Invalid value/);
	expect(() => parseCliArgs(['--codex-retention-days', '0'])).toThrow(/Invalid value/);
	expect(() => parseCliArgs(['--codex-retention-days'])).toThrow(/Missing numeric value/);
	expect(() =>
		discoverLiveSets('/tmp/attempts', '/tmp/tools', () => ({ ok: false, stdout: '' }))
	).toThrow(/tracker runs/i);
});

test('prunes Codex SQLite database under bun runtime via openSqlite', async () => {
	const root = await makeRoot();
	const dbPath = join(root, 'thread_history_1.sqlite');
	const now = Date.parse('2026-12-05T19:00:00Z');
	const script = `
		import { Database } from 'bun:sqlite';
		import { pruneHostDisk } from './scripts/prune-host-disk.ts';
		const db = new Database(${JSON.stringify(dbPath)});
		db.exec('PRAGMA auto_vacuum = INCREMENTAL; CREATE TABLE thread_turns (thread_id TEXT, turn_id TEXT, started_at INTEGER); CREATE TABLE thread_items (thread_id TEXT, turn_id TEXT, item_id TEXT, created_at_ms INTEGER, item_json TEXT);');
		db.prepare('INSERT INTO thread_turns VALUES (?, ?, ?)').run('old', 't1', ${Math.floor((now - 30 * 86_400_000) / 1000)});
		db.prepare('INSERT INTO thread_items VALUES (?, ?, ?, ?, ?)').run('old', 't1', 'i1', ${now - 30 * 86_400_000}, 'old');
		db.close();
		const res = await pruneHostDisk({ codexDbPath: ${JSON.stringify(dbPath)}, codexRetentionDays: 14, codexQuiet: () => ({ quiet: true }), apply: true, now: ${now} });
		console.log(JSON.stringify(res.codex));
	`;
	const res = spawnSync(bunBinary(), ['-e', script], { encoding: 'utf8' });
	expect(res.status, res.stderr).toBe(0);
	expect(JSON.parse(res.stdout)).toMatchObject({
		status: 'pruned',
		deletedItems: 1,
		deletedTurns: 1
	});
});
