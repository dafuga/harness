import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { fixture, holdCheckWorker, runCheckCommand, submit } from './shared-checks.fixture';

function readQueued(home: string) {
	const path = join(home, 'checks', 'queue.sqlite');
	if (!existsSync(path)) return [];
	const db = new DatabaseSync(path);
	try {
		db.exec('PRAGMA busy_timeout=5000');
		return db
			.prepare(
				'SELECT priority, request FROM slot_requests WHERE result IS NULL ORDER BY priority, rowid'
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
