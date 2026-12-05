import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { fixture, holdCheckWorker, runCheckCommand, submit } from './shared-checks.fixture';

const checkQueueModule = resolve('scripts/shared-checks/checkQueue.ts');

function runQueueScript(script: string, args: string[]) {
	const out = execFileSync(
		'bun',
		['-e', `import { CheckQueue } from ${JSON.stringify(checkQueueModule)};\n${script}`, ...args],
		{ encoding: 'utf8', timeout: 30_000 }
	);
	return JSON.parse(out);
}

function readQueued(home: string) {
	const path = join(home, 'checks', 'queue.sqlite');
	if (!existsSync(path)) return [];
	const db = new DatabaseSync(path);
	try {
		db.exec('PRAGMA busy_timeout=5000');
		return db
			.prepare(
				'SELECT priority, request FROM requests WHERE result IS NULL ORDER BY priority, rowid'
			)
			.all()
			.map((row) => {
				const request = JSON.parse(String(row.request));
				return {
					id: String(request.id),
					item: request.item as string | undefined,
					priorityRank: Number(row.priority),
					priority: String(request.priority)
				};
			});
	} finally {
		db.close();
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
	const home = mkdtempSync(join(tmpdir(), 'harness-check-priority-fixed-'));
	try {
		const result = runQueueScript(
			`
			const [home] = process.argv.slice(1);
			const queue = new CheckQueue(home);
			const repo = '/tmp/repo';
			queue.add({ id: 'explicit-normal', repo, commit: 'a'.repeat(40), release: false, priority: 'normal', explicitPriority: true });
			queue.add({ id: 'explicit-low', repo, commit: 'b'.repeat(40), release: false, priority: 'low', explicitPriority: true });
			queue.add({ id: 'default-normal', repo, commit: 'c'.repeat(40), release: false, priority: 'normal' });
			const pending = queue.pending().map(({ id, priority }) => ({ id, priority }));
			queue.close();
			console.log(JSON.stringify(pending));
			`,
			[home]
		);
		expect(result).toEqual([
			{ id: 'default-normal', priority: 'urgent' },
			{ id: 'explicit-normal', priority: 'normal' },
			{ id: 'explicit-low', priority: 'low' }
		]);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

async function withHeldFixture(
	run: (
		inputs: ReturnType<typeof fixture>,
		unlock: () => void,
		submissions: Promise<Awaited<ReturnType<typeof submit>>>[]
	) => Promise<void>
) {
	const inputs = fixture();
	const release = holdCheckWorker(inputs);
	let released = false;
	const unlock = () => {
		if (!released) {
			released = true;
			release();
		}
	};
	const submissions: Promise<Awaited<ReturnType<typeof submit>>>[] = [];
	try {
		await run(inputs, unlock, submissions);
	} finally {
		unlock();
		await Promise.allSettled(submissions);
		rmSync(inputs.folder, { recursive: true, force: true });
	}
}

function submitUrgentExact(inputs: ReturnType<typeof fixture>, commit: string, item: string) {
	return runCheckCommand(inputs, inputs.home, [
		'--commit',
		commit,
		'--item',
		item,
		'--exact',
		'--priority',
		'urgent'
	]);
}

test('CLI submissions queue non-release combined checks with waiters as urgent while lone checks stay normal', async () => {
	await withHeldFixture(async (inputs, unlock, submissions) => {
		submissions.push(submit(inputs, inputs.first, 'first1'));
		await expect.poll(() => readQueued(inputs.home).length, { timeout: 10_000 }).toBe(1);
		expect(readQueued(inputs.home)).toMatchObject([
			{ item: 'first1', priorityRank: 1, priority: 'normal' }
		]);
		submissions.push(submit(inputs, inputs.second, 'second2'));
		await expect.poll(() => readQueued(inputs.home).length, { timeout: 10_000 }).toBe(2);
		expect(readQueued(inputs.home)).toMatchObject([
			{ item: 'first1', priorityRank: 0, priority: 'urgent' },
			{ item: 'second2', priorityRank: 0, priority: 'urgent' }
		]);
		submissions.push(submitUrgentExact(inputs, inputs.first, 'exact03'));
		await expect.poll(() => readQueued(inputs.home).length, { timeout: 10_000 }).toBe(3);
		expect(readQueued(inputs.home).map(({ item }) => item)).toEqual([
			'first1',
			'second2',
			'exact03'
		]);
		unlock();
		const [combinedFirst, combinedSecond, exactThird] = await Promise.all(submissions);
		expect([combinedFirst.code, combinedSecond.code, exactThird.code]).toEqual([0, 0, 0]);
		expect(combinedFirst.result.batch).toHaveLength(2);
		expect(exactThird.result.batch).toEqual([inputs.first]);
		const notes = readFileSync(inputs.notes, 'utf8');
		expect(notes.indexOf('note first1')).toBeLessThan(notes.indexOf('note exact03'));
	});
}, 120_000);

test('lone non-release CLI check stays normal and yields to a later urgent check', async () => {
	await withHeldFixture(async (inputs, unlock, submissions) => {
		submissions.push(submit(inputs, inputs.first, 'lone01'));
		await expect.poll(() => readQueued(inputs.home).length, { timeout: 10_000 }).toBe(1);
		submissions.push(submitUrgentExact(inputs, inputs.second, 'urg002'));
		await expect.poll(() => readQueued(inputs.home).length, { timeout: 10_000 }).toBe(2);
		expect(readQueued(inputs.home)).toMatchObject([
			{ item: 'urg002', priorityRank: 0, priority: 'urgent' },
			{ item: 'lone01', priorityRank: 1, priority: 'normal' }
		]);
		unlock();
		const results = await Promise.all(submissions);
		expect(results.map(({ code }) => code)).toEqual([0, 0]);
		const notes = readFileSync(inputs.notes, 'utf8');
		expect(notes.indexOf('note urg002')).toBeLessThan(notes.indexOf('note lone01'));
	});
}, 120_000);
