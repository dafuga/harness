import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';

const checkQueueModule = resolve('scripts/shared-checks/checkQueue.ts');

function runQueueScript(script: string, args: string[]) {
	const out = execFileSync(
		'bun',
		['-e', `import { CheckQueue } from ${JSON.stringify(checkQueueModule)};\n${script}`, ...args],
		{ encoding: 'utf8', timeout: 30_000 }
	);
	return JSON.parse(out);
}

function withQueue(run: string, setup?: (home: string) => void) {
	const home = mkdtempSync(join(tmpdir(), 'harness-check-priority-'));
	try {
		setup?.(home);
		return runQueueScript(
			`const [home] = process.argv.slice(1); const queue = new CheckQueue(home);\n${run}\nqueue.close();`,
			[home]
		);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
}

test('CheckQueue raises non-release combined checks with waiters to urgent and leaves lone checks normal', () => {
	const home = mkdtempSync(join(tmpdir(), 'harness-check-priority-'));
	try {
		const result = runQueueScript(
			`
			const [home] = process.argv.slice(1);
			const queue = new CheckQueue(home);
			const repo = '/tmp/repo';
			const baseReq = { repo, release: false, priority: 'normal' };
			queue.add({ ...baseReq, id: 'lone', commit: 'a'.repeat(40), item: 'lone' });
			const afterLone = queue.pending().map(({ id, priority }) => ({ id, priority }));
			queue.add({ ...baseReq, id: 'second', commit: 'b'.repeat(40), item: 'second' });
			const afterSecond = queue.pending().map(({ id, priority }) => ({ id, priority }));
			queue.add({ ...baseReq, id: 'release', commit: 'c'.repeat(40), item: 'release', release: true, priority: 'urgent' });
			const withRelease = queue.pending().map(({ id, priority }) => ({ id, priority }));
			queue.cancel(repo, 'second');
			const afterCancel = queue.pending().map(({ id, priority }) => ({ id, priority }));
			queue.add({ ...baseReq, id: 'landing', commit: 'd'.repeat(40), item: 'landing', exact: true });
			const withLandingBehind = queue.pending().map(({ id, priority }) => ({ id, priority }));
			queue.cancel(repo, 'lone');
			queue.cancel(repo, 'release');
			queue.add({ ...baseReq, id: 'after-landing', commit: 'e'.repeat(40), item: 'after-landing' });
			const withLandingAhead = queue.pending().map(({ id, priority }) => ({ id, priority }));
			queue.close();
			console.log(JSON.stringify({ afterLone, afterSecond, withRelease, afterCancel, withLandingBehind, withLandingAhead }));
			`,
			[home]
		);

		expect(result.afterLone).toEqual([{ id: 'lone', priority: 'normal' }]);
		expect(result.afterSecond).toEqual([
			{ id: 'lone', priority: 'urgent' },
			{ id: 'second', priority: 'urgent' }
		]);
		expect(result.withRelease).toEqual([
			{ id: 'lone', priority: 'urgent' },
			{ id: 'second', priority: 'urgent' },
			{ id: 'release', priority: 'urgent' }
		]);
		expect(result.afterCancel).toEqual([
			{ id: 'release', priority: 'urgent' },
			{ id: 'lone', priority: 'normal' }
		]);
		expect(result.withLandingBehind).toEqual([
			{ id: 'lone', priority: 'urgent' },
			{ id: 'release', priority: 'urgent' },
			{ id: 'landing', priority: 'normal' }
		]);
		expect(result.withLandingAhead).toEqual([
			{ id: 'landing', priority: 'normal' },
			{ id: 'after-landing', priority: 'normal' }
		]);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test('CheckQueue keeps explicit normal and low priorities unchanged even when batched', () => {
	const result = withQueue(`
		const repo = '/tmp/repo';
		queue.add({ id: 'explicit-normal', repo, commit: 'a'.repeat(40), release: false, priority: 'normal', explicitPriority: true });
		queue.add({ id: 'explicit-low', repo, commit: 'b'.repeat(40), release: false, priority: 'low', explicitPriority: true });
		queue.add({ id: 'default-normal', repo, commit: 'c'.repeat(40), release: false, priority: 'normal' });
		console.log(JSON.stringify(queue.pending().map(({ id, priority }) => ({ id, priority }))));
	`);
	expect(result).toEqual([
		{ id: 'default-normal', priority: 'urgent' },
		{ id: 'explicit-normal', priority: 'normal' },
		{ id: 'explicit-low', priority: 'low' }
	]);
});

test('CheckQueue isolates priority promotion per repository and handles exact deduplication', () => {
	const result = withQueue(`
		const pick = () => queue.pending().map(({ id, priority }) => ({ id, priority }));
		queue.add({ id: 'a1', repo: '/tmp/repo-a', commit: 'a'.repeat(40), release: false, priority: 'normal' });
		queue.add({ id: 'aRel', repo: '/tmp/repo-a', commit: 'b'.repeat(40), release: true, priority: 'urgent' });
		queue.add({ id: 'b1', repo: '/tmp/repo-b', commit: 'c'.repeat(40), release: false, priority: 'normal' });
		const crossRepo = pick();
		queue.add({ id: 'land', repo: '/tmp/repo-a', commit: 'd'.repeat(40), item: 'item01', release: false, exact: true, priority: 'normal' });
		const withExact = pick();
		const dedupId = queue.add({ id: 'land-dup', repo: '/tmp/repo-a', commit: 'd'.repeat(40), item: 'item01', release: false, exact: true, priority: 'normal' });
		queue.cancel('/tmp/repo-a', 'land');
		console.log(JSON.stringify({ crossRepo, withExact, dedupId, afterCancel: pick() }));
	`);
	expect(result.crossRepo).toEqual([
		{ id: 'aRel', priority: 'urgent' },
		{ id: 'a1', priority: 'normal' },
		{ id: 'b1', priority: 'normal' }
	]);
	expect(result.withExact).toEqual([
		{ id: 'a1', priority: 'urgent' },
		{ id: 'aRel', priority: 'urgent' },
		{ id: 'b1', priority: 'normal' },
		{ id: 'land', priority: 'normal' }
	]);
	expect(result.dedupId).toBe('land');
	expect(result.afterCancel).toEqual(result.crossRepo);
});

test('CheckQueue backfills legacy queue rows so promoted rows revert when waiters leave', () => {
	const result = withQueue(
		`
		const pick = () => queue.pending().map(({ id, priority }) => ({ id, priority }));
		queue.add({ id: 'waiter', repo: '/tmp/repo-a', commit: 'b'.repeat(40), release: false, priority: 'normal' });
		const promoted = pick();
		queue.cancel('/tmp/repo-a', 'waiter');
		console.log(JSON.stringify({ promoted, reverted: pick() }));
		`,
		(home) => {
			const db = new DatabaseSync(join(home, 'queue.sqlite'));
			db.exec(
				'CREATE TABLE slot_requests (id TEXT PRIMARY KEY, priority INTEGER NOT NULL, request TEXT NOT NULL, result TEXT, notified INTEGER NOT NULL DEFAULT 0)'
			);
			db.prepare('INSERT INTO slot_requests (id, priority, request) VALUES (?, ?, ?)').run(
				'legacy-lone',
				1,
				JSON.stringify({
					id: 'legacy-lone',
					repo: '/tmp/repo-a',
					commit: 'a'.repeat(40),
					release: false,
					priority: 'normal'
				})
			);
			db.close();
		}
	);
	expect(result.promoted).toEqual([
		{ id: 'legacy-lone', priority: 'urgent' },
		{ id: 'waiter', priority: 'urgent' }
	]);
	expect(result.reverted).toEqual([{ id: 'legacy-lone', priority: 'normal' }]);
});
