import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerIgnoreExpiryRepository } from '../../src/repositories/projects-sessions/TrackerIgnoreExpiryRepository';

type Row = { id: string; title: string; status: string; ignored_until: string };
type Outcome = { result: unknown; operation: unknown };

const unitId = 'repository.projects-sessions-tracker-ignore-expiry';
const symbol = 'TrackerIgnoreExpiryRepository';
const sample: Row = {
	id: 'a1',
	title: 'Sample',
	status: 'ignored',
	ignored_until: '2026-01-01T00:00:00Z'
};
const selectSql =
	"SELECT id, title, status, needs_daniel, resolved, every, ignored_until, ignored_prev_status FROM items WHERE deleted = 0 AND title IS NOT NULL AND status = 'ignored' AND ignored_until IS NOT NULL";

function makeStore(rows: Row[], current: Record<string, Row>, outcomes: Outcome[]) {
	const prepare = vi.fn((_sql: string) => ({
		all: () => rows,
		get: (id: string) => current[id]
	}));
	const commitLocal = vi.fn((decide: () => Outcome) => {
		outcomes.push(decide());
	});
	const store = { database: { prepare }, commitLocal } as unknown as ConstructorParameters<
		typeof TrackerIgnoreExpiryRepository
	>[0];
	return { store, prepare, commitLocal };
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('reads ignores with an end, ordered by id', () => {
	const outcomes: Outcome[] = [];
	const { store, prepare, commitLocal } = makeStore([], {}, outcomes);
	const plan = vi.fn();
	const result = new TrackerIgnoreExpiryRepository(store).restore(plan as never);
	expect(result).toBeUndefined();
	expect(prepare).toHaveBeenCalledTimes(1);
	expect(String(prepare.mock.calls[0][0]).replace(/\s+/g, ' ')).toBe(`${selectSql} ORDER BY id`);
	expect(plan).not.toHaveBeenCalled();
	expect(commitLocal).not.toHaveBeenCalled();
	record('reads-ignores-with-end', [
		{ name: 'empty scan returns undefined', input: { rows: [] }, output: undefined }
	]);
});

test('commits a planned row using fields from the current row', () => {
	const outcomes: Outcome[] = [];
	const current = { a1: { ...sample, title: 'Fresh' } };
	const { store, prepare, commitLocal } = makeStore([sample], current, outcomes);
	const plan = vi.fn((row: Row) => ({ status: 'open', title: row.title }));
	new TrackerIgnoreExpiryRepository(store).restore(plan as never);
	expect(commitLocal).toHaveBeenCalledTimes(1);
	const lockSql = String(prepare.mock.calls[1][0]).replace(/\s+/g, ' ');
	expect(lockSql.endsWith('AND id = ?')).toBe(true);
	expect(outcomes[0]).toEqual({
		result: undefined,
		operation: { itemId: 'a1', fields: { status: 'open', title: 'Fresh' } }
	});
	expect(plan.mock.calls.map(([row]) => row.title)).toEqual(['Sample', 'Fresh']);
	record('commits-planned-restore', [
		{
			name: 'planned row commits current fields',
			input: { scanned: sample, current: current.a1 },
			output: outcomes[0]
		}
	]);
});

test('rows the plan does not end take no lock', () => {
	const b2 = { ...sample, id: 'b2' };
	const rows = [sample, b2];
	const current = { a1: sample, b2 };
	const outcomes: Outcome[] = [];
	const { store, commitLocal } = makeStore(rows, current, outcomes);
	const plan = (row: Row) => (row.id === 'b2' ? { status: 'open' } : undefined);
	new TrackerIgnoreExpiryRepository(store).restore(plan as never);
	expect(commitLocal).toHaveBeenCalledTimes(1);
	expect(outcomes[0].operation).toEqual({ itemId: 'b2', fields: { status: 'open' } });

	const freshOutcomes: Outcome[] = [];
	const fresh = makeStore(rows, current, freshOutcomes);
	new TrackerIgnoreExpiryRepository(fresh.store).restore(() => undefined);
	expect(fresh.commitLocal).not.toHaveBeenCalled();
	record('unplanned-rows-take-no-lock', [
		{
			name: 'only planned row is committed',
			input: { rows: ['a1', 'b2'] },
			output: outcomes[0].operation
		}
	]);
});

test('a row that vanishes under the lock writes nothing', () => {
	const outcomes: Outcome[] = [];
	const { store } = makeStore([sample], {}, outcomes);
	const plan = vi.fn(() => ({ status: 'open' }));
	new TrackerIgnoreExpiryRepository(store).restore(plan);
	expect(outcomes[0]).toStrictEqual({ result: undefined, operation: undefined });
	expect(plan).toHaveBeenCalledTimes(1);
	record('row-vanished-no-operation', [
		{ name: 'vanished row writes nothing', input: { current: null }, output: outcomes[0] }
	]);
});

test('a current row the plan now declines writes nothing', () => {
	const outcomes: Outcome[] = [];
	const { store } = makeStore([sample], { a1: sample }, outcomes);
	const plan = vi.fn().mockReturnValueOnce({ status: 'open' }).mockReturnValueOnce(undefined);
	new TrackerIgnoreExpiryRepository(store).restore(plan as never);
	expect(outcomes[0].result).toBeUndefined();
	expect(outcomes[0].operation).toBeUndefined();
	record('replan-declines-no-operation', [
		{ name: 'declined replan writes nothing', input: { current: sample }, output: outcomes[0] }
	]);
});
