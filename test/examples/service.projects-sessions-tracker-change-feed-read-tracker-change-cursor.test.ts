import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { readTrackerChangeCursor } from '../../src/services/projects-sessions/tracker-change-feed/readTrackerChangeCursor';
import type { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';

const unitId = 'service.projects-sessions-tracker-change-feed-read-tracker-change-cursor';
const symbol = 'readTrackerChangeCursor';
const evidence = 'examples-cases';
const cursorPattern = /^db1\.42\.[0-9a-f]{16}$/;

/** A store whose database answers prepare with the given function; the journal head is 42. */
function fakeStore(prepare: () => { all: () => unknown[] }): TrackerPersistenceService {
	return {
		dbId: 'db1',
		maxSeq: () => 42,
		database: { prepare }
	} as unknown as TrackerPersistenceService;
}

/** A store whose every run query returns the same rows. */
function runsStore(rows: unknown[]): TrackerPersistenceService {
	return fakeStore(() => ({ all: () => rows }));
}

test('Joins the database id, journal head and a run digest', () => {
	const rows = [{ id: 1, state: 'running' }];
	const prepare = vi.fn(() => ({ all: () => rows }));
	const store = fakeStore(prepare);

	const first = readTrackerChangeCursor(store);
	expect(first).toMatch(cursorPattern);
	expect(prepare).toHaveBeenCalledTimes(2);

	const second = readTrackerChangeCursor(store);
	expect(second).toBe(first);
	expect(prepare).toHaveBeenCalledTimes(4);

	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'cursor-joins-db-id-seq-and-digest',
			evidence,
			file: 'cursor-joins-db-id-seq-and-digest.json'
		},
		[
			{
				name: 'first read joins the database id, journal head and a digest of the recent runs',
				input: { dbId: 'db1', maxSeq: 42, runs: rows },
				output: first
			},
			{
				name: 'a second read of the unchanged store returns the same cursor',
				input: { dbId: 'db1', maxSeq: 42, runs: rows },
				output: second
			}
		]
	);
});

test('Changes the cursor when a recent run changes', () => {
	const running = readTrackerChangeCursor(runsStore([{ id: 1, state: 'running' }]));
	const done = readTrackerChangeCursor(runsStore([{ id: 1, state: 'done' }]));

	expect(running.startsWith('db1.42.')).toBe(true);
	expect(done.startsWith('db1.42.')).toBe(true);
	expect(done).not.toBe(running);

	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'run-changes-change-the-digest',
			evidence,
			file: 'run-changes-change-the-digest.json'
		},
		[
			{
				name: 'a run still running yields a cursor with the database and journal prefix',
				input: { dbId: 'db1', maxSeq: 42, runs: [{ id: 1, state: 'running' }] },
				output: running
			},
			{
				name: 'the same run finished yields a different digest under the same prefix',
				input: { dbId: 'db1', maxSeq: 42, runs: [{ id: 1, state: 'done' }] },
				output: done
			}
		]
	);
});

test('Treats missing run tables as no runs', () => {
	const missing = fakeStore(() => {
		throw new Error('no such table');
	});
	const missingCursor = readTrackerChangeCursor(missing);
	const emptyCursor = readTrackerChangeCursor(runsStore([]));

	expect(missingCursor).toMatch(cursorPattern);
	expect(missingCursor).toBe(emptyCursor);

	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'missing-run-tables-count-as-no-runs',
			evidence,
			file: 'missing-run-tables-count-as-no-runs.json'
		},
		[
			{
				name: 'a store whose run queries throw no such table reads as having no runs',
				input: { dbId: 'db1', maxSeq: 42, prepare: 'throws Error: no such table' },
				output: missingCursor
			},
			{
				name: 'a store whose run queries return no rows gives the same cursor',
				input: { dbId: 'db1', maxSeq: 42, runs: [] },
				output: emptyCursor
			}
		]
	);
});
