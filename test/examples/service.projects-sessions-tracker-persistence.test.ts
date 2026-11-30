import { DatabaseSync } from 'node:sqlite';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import type { TrackerOperation } from '../../src/repositories/projects-sessions/TrackerOperationRepository.types';

const NOW = 1_780_000_000_000;
const NODE = 'fixture-node';

function makeStore(database = new DatabaseSync(':memory:')) {
	const now = () => NOW;
	return { now, store: new TrackerPersistenceService(database, NODE, { now }) };
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-persistence',
			symbol: 'TrackerPersistenceService',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('constructor validates node and sets identity', () => {
	const { now, store } = makeStore();
	expect(() => new TrackerPersistenceService(new DatabaseSync(':memory:'), '')).toThrow(
		new TypeError('Tracker node name is required')
	);
	expect(() => new TrackerPersistenceService(new DatabaseSync(':memory:'), 'has space')).toThrow(
		new TypeError('Tracker node name is required')
	);
	expect(store.node).toBe(NODE);
	expect(store.now).toBe(now);
	expect(store.chiefReview).toBe(false);
	expect(typeof store.dbId).toBe('string');
	expect(store.dbId.length).toBeGreaterThan(0);
	expect(typeof store.createdAt).toBe('number');
	expect(store.maxSeq()).toBe(0);
	record('constructor-validates-node-and-sets-identity', [
		{ name: 'blank node name is rejected', input: '', error: 'Tracker node name is required' },
		{
			name: 'spaced node name is rejected',
			input: 'has space',
			error: 'Tracker node name is required'
		},
		{ name: 'fixture node exposes its identity', input: NODE, output: { node: NODE, maxSeq: 0 } }
	]);
});

test('append local writes a sequenced operation and notifies', () => {
	const { store } = makeStore();
	const listener = vi.fn();
	const unsubscribe = store.subscribe(listener);
	const op = store.appendLocal({ itemId: 'i1', fields: { title: 'T' }, actor: 'Ana' });
	expect(op).toEqual({
		op_id: '001780000000000-000000-fixture-node',
		item_id: 'i1',
		fields: { title: 'T' },
		hlc: '001780000000000-000000-fixture-node',
		node: NODE,
		actor: 'Ana'
	});
	expect(listener).toHaveBeenCalledTimes(1);
	const second = store.appendLocal({ itemId: 'i1', fields: { title: 'U' } });
	expect(second.hlc).toBe('001780000000000-000001-fixture-node');
	expect(store.maxSeq()).toBe(2);
	expect(store.opsSince(0, 10).map((row) => row.seq)).toEqual([1, 2]);
	expect(store.opsSince(0, 10).map((row) => row.op_id)).toEqual([op.op_id, second.op_id]);
	expect(store.opsSince(1, 10)).toHaveLength(1);
	unsubscribe();
	store.appendLocal({ itemId: 'i1', fields: { title: 'V' } });
	expect(listener).toHaveBeenCalledTimes(2);
	record('append-local-writes-a-sequenced-operation-and-notifies', [
		{ name: 'first local op uses the hybrid clock', input: { itemId: 'i1' }, output: op },
		{
			name: 'second op at the same time increments the counter',
			input: { itemId: 'i1' },
			output: second.hlc
		},
		{ name: 'max sequence after two appends', input: 'maxSeq', output: 2 }
	]);
});

test('apply ops deduplicates and counts by node', () => {
	const { store } = makeStore();
	const listener = vi.fn();
	store.subscribe(listener);
	store.appendLocal({ itemId: 'i1', fields: { title: 'T' } });
	expect(listener).toHaveBeenCalledTimes(1);
	const remote: TrackerOperation = {
		op_id: '001780000000500-000000-remote',
		item_id: 'i2',
		fields: { title: 'R' },
		hlc: '001780000000500-000000-remote',
		node: 'remote'
	};
	expect(store.applyOps([remote])).toBe(1);
	expect(listener).toHaveBeenCalledTimes(2);
	expect(store.applyOps([remote])).toBe(0);
	expect(listener).toHaveBeenCalledTimes(2);
	expect(store.countOpsSince(0)).toBe(2);
	expect(store.countOpsSince(0, 'remote')).toBe(1);
	expect(store.countLocalOpsSince(0)).toBe(1);
	expect(store.countOpsSince(1)).toBe(1);
	expect(store.opsSince(0, 10, { onlyNode: 'remote' })).toEqual([{ seq: 2, ...remote }]);
	expect(() => store.applyOps([{ ...remote, op_id: 'x', hlc: undefined } as never])).toThrow(
		new TypeError('malformed op')
	);
	record('apply-ops-deduplicates-and-counts-by-node', [
		{ name: 'first remote apply inserts one op', input: remote.op_id, output: 1 },
		{ name: 'repeated remote apply inserts nothing', input: remote.op_id, output: 0 },
		{ name: 'malformed op is rejected', input: 'hlc undefined', error: 'malformed op' }
	]);
});

test('commit local notifies only when an operation is written', () => {
	const { store } = makeStore();
	const listener = vi.fn();
	store.subscribe(listener);
	expect(store.commitLocal(() => ({ result: 'kept' }))).toBe('kept');
	expect(listener).not.toHaveBeenCalled();
	expect(store.maxSeq()).toBe(0);
	expect(
		store.commitLocal(() => ({
			result: 'wrote',
			operation: { itemId: 'i3', fields: { title: 'C' } }
		}))
	).toBe('wrote');
	expect(listener).toHaveBeenCalledTimes(1);
	expect(store.maxSeq()).toBe(1);
	expect(store.opsSince(0, 10)[0]).toMatchObject({ item_id: 'i3', node: NODE });
	record('commit-local-notifies-only-when-an-operation-is-written', [
		{ name: 'decision without operation emits no change', input: 'kept', output: 'kept' },
		{ name: 'decision with operation emits one change', input: 'wrote', output: 'wrote' }
	]);
});

test('meta round-trips and is atomic', () => {
	const database = new DatabaseSync(':memory:');
	const { store } = makeStore(database);
	expect(store.getMeta('nope')).toBeNull();
	store.writeMeta({ a: '1', b: '2' });
	expect(store.getMeta('a')).toBe('1');
	expect(store.getMeta('b')).toBe('2');
	store.writeMeta({ a: '3' });
	expect(store.getMeta('a')).toBe('3');
	expect(store.getMeta('b')).toBe('2');
	const again = new TrackerPersistenceService(database, NODE, { now: () => NOW });
	expect(again.dbId).toBe(store.dbId);
	record('meta-round-trips-and-is-atomic', [
		{ name: 'missing key reads as null', input: 'nope', output: null },
		{ name: 'group write keeps untouched keys', input: { a: '3' }, output: { a: '3', b: '2' } },
		{ name: 'second service shares the database id', input: NODE, output: store.dbId }
	]);
});
