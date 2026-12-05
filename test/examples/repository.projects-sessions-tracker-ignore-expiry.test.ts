import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerIgnoreExpiryRepository } from '../../src/repositories/projects-sessions/TrackerIgnoreExpiryRepository';

const unitId = 'repository.projects-sessions-tracker-ignore-expiry';
const symbol = 'TrackerIgnoreExpiryRepository';
const scanSql =
	"SELECT id, title, status, needs_daniel, resolved, every, ignored_until, ignored_prev_status FROM items WHERE deleted = 0 AND title IS NOT NULL AND status = 'ignored' AND ignored_until IS NOT NULL ORDER BY id";

const a1 = { id: 'a1', title: 'Sample', status: 'ignored', ignored_until: '2026-01-01T00:00:00Z' };

/** Builds a network-free store fake; `rows` and `current` are read lazily, so callers may set them first. */
function makeStore(rows: unknown[], current: Record<string, unknown>) {
	const outcomes: unknown[] = [];
	const prepare = vi.fn((_sql: string) => ({
		all: () => rows,
		get: (id: string) => current[id]
	}));
	const commitLocal = vi.fn((decide: () => unknown) => {
		outcomes.push(decide());
	});
	const store = { database: { prepare }, commitLocal } as unknown as ConstructorParameters<
		typeof TrackerIgnoreExpiryRepository
	>[0];
	return { store, prepare, commitLocal, outcomes };
}

const normalize = (sql: string) => sql.replace(/\s+/g, ' ').trim();

test('scan selects only live ignored items with an end, ordered by id', () => {
	const { store, prepare, commitLocal } = makeStore([], {});
	const plan = vi.fn();
	const result = new TrackerIgnoreExpiryRepository(store).restore(plan);
	expect(result).toBeUndefined();
	expect(prepare).toHaveBeenCalledTimes(1);
	const sql = normalize(prepare.mock.calls[0]?.[0] ?? '');
	expect(sql).toBe(scanSql);
	expect(plan).not.toHaveBeenCalled();
	expect(commitLocal).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'reads-ignores-with-end',
			evidence: 'examples-cases',
			file: 'reads-ignores-with-end.json'
		},
		[
			{
				name: 'empty scan reads the ordered ignore query and commits nothing',
				input: { rows: [] },
				output: { returned: result, prepareCalls: 1, sql, planCalls: 0, commitCalls: 0 }
			}
		]
	);
});

test('planned row is re-read and committed with fields from the current row', () => {
	const rows = [a1];
	const current: Record<string, unknown> = { a1: { ...a1, title: 'Fresh' } };
	const { store, prepare, commitLocal, outcomes } = makeStore(rows, current);
	const plan = vi.fn((row: { title: string }) => ({ status: 'open', title: row.title }));
	new TrackerIgnoreExpiryRepository(store).restore(plan as never);
	expect(commitLocal).toHaveBeenCalledTimes(1);
	const rereadSql = normalize(prepare.mock.calls[1]?.[0] ?? '');
	expect(rereadSql.endsWith('AND id = ?')).toBe(true);
	expect(outcomes[0]).toEqual({
		result: undefined,
		operation: { itemId: 'a1', fields: { status: 'open', title: 'Fresh' } }
	});
	expect(plan).toHaveBeenCalledTimes(2);
	expect(plan.mock.calls[0]?.[0]).toEqual(a1);
	expect(plan.mock.calls[1]?.[0]).toEqual({ ...a1, title: 'Fresh' });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'commits-planned-restore',
			evidence: 'examples-cases',
			file: 'commits-planned-restore.json'
		},
		[
			{
				name: 'planned row commits fields planned from the re-read current row',
				input: { scanned: a1, current: current.a1 },
				output: {
					outcome: outcomes[0],
					planCalls: plan.mock.calls.length,
					rereadSqlSuffix: 'AND id = ?'
				}
			}
		]
	);
});

test('rows the plan does not end are never committed', () => {
	const b2 = { ...a1, id: 'b2' };
	const rows = [a1, b2];
	const current: Record<string, unknown> = { a1, b2 };
	const { store, commitLocal, outcomes } = makeStore(rows, current);
	const plan = (row: { id: string }) => (row.id === 'b2' ? { status: 'open' } : undefined);
	new TrackerIgnoreExpiryRepository(store).restore(plan);
	expect(commitLocal).toHaveBeenCalledTimes(1);
	const committed = outcomes[0] as { operation: { itemId: string } };
	expect(committed.operation.itemId).toBe('b2');
	const fresh = makeStore(rows, current);
	new TrackerIgnoreExpiryRepository(fresh.store).restore(vi.fn(() => undefined));
	expect(fresh.commitLocal).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'unplanned-rows-take-no-lock',
			evidence: 'examples-cases',
			file: 'unplanned-rows-take-no-lock.json'
		},
		[
			{
				name: 'only the planned row b2 is committed; unplanned a1 is skipped',
				input: { rows: ['a1', 'b2'] },
				output: { commitCalls: 1, itemId: committed.operation.itemId }
			},
			{
				name: 'a plan that ends no row takes no writer lock',
				input: { rows: ['a1', 'b2'], plan: 'always undefined' },
				output: { commitCalls: 0 }
			}
		]
	);
});

test('row that no longer matches under the lock writes nothing', () => {
	const rows = [a1];
	const current: Record<string, unknown> = {};
	const { store, commitLocal, outcomes } = makeStore(rows, current);
	const plan = vi.fn(() => ({ status: 'open' }));
	new TrackerIgnoreExpiryRepository(store).restore(plan);
	expect(outcomes[0]).toStrictEqual({ result: undefined, operation: undefined });
	expect(plan).toHaveBeenCalledTimes(1);
	expect(commitLocal).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'row-vanished-no-operation',
			evidence: 'examples-cases',
			file: 'row-vanished-no-operation.json'
		},
		[
			{
				name: 'row missing under the lock yields no operation',
				input: { scanned: a1, current: null },
				output: { outcome: outcomes[0], planCalls: plan.mock.calls.length }
			}
		]
	);
});

test('current row the plan now declines writes nothing', () => {
	const rows = [a1];
	const current: Record<string, unknown> = { a1 };
	const { store, outcomes } = makeStore(rows, current);
	const plan = vi.fn().mockReturnValueOnce({ status: 'open' }).mockReturnValueOnce(undefined);
	new TrackerIgnoreExpiryRepository(store).restore(plan as never);
	const outcome = outcomes[0] as { result: unknown; operation: unknown };
	expect(outcome.result).toBeUndefined();
	expect(outcome.operation).toBeUndefined();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'replan-declines-no-operation',
			evidence: 'examples-cases',
			file: 'replan-declines-no-operation.json'
		},
		[
			{
				name: 'plan that declines the re-read row yields no operation',
				input: { scanned: a1, current: a1 },
				output: {
					result: outcome.result,
					operation: outcome.operation,
					planCalls: plan.mock.calls.length
				}
			}
		]
	);
});
