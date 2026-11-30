import { DatabaseSync } from 'node:sqlite';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerPhoneReplicaService } from '../../src/services/projects-sessions/TrackerPhoneReplicaService';
import { PhoneReplicaWriteService } from '../../src/services/projects-sessions/tracker-phone-replica-service/PhoneReplicaWriteService';

const now = Date.parse('2026-11-21T10:00:00Z');
const scope = 'a'.repeat(64);

function setup() {
	const store = new TrackerPersistenceService(new DatabaseSync(':memory:'), 'hub-node', {
		now: () => now
	});
	store.appendLocal({ itemId: 'item1', fields: { title: 'Task one', status: 'open' } });
	return { store, service: new TrackerPhoneReplicaService(store, () => now) };
}

function pull(service: TrackerPhoneReplicaService, params: Record<string, string>) {
	return service.pull(new URLSearchParams(params)).json();
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-phone-replica',
			symbol: 'TrackerPhoneReplicaService',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

const invalid = { kind: 'error', code: 'invalidRequest' };

test('rejects-invalid-requests', async () => {
	const { service } = setup();
	const response = service.pull(new URLSearchParams({ scope: 'short' }));
	expect(response.status).toBe(400);
	expect(await response.json()).toEqual(invalid);
	expect(response.headers.get('cache-control')).toBe('private, no-store');
	const conflicting = await pull(service, { scope, cursor: 'c', continuation: 'x' });
	const blank = await pull(service, { scope, cursor: '' });
	const long = await pull(service, { scope, cursor: 'x'.repeat(513) });
	for (const body of [conflicting, blank, long]) expect(body).toEqual(invalid);
	record('rejects-invalid-requests', [
		{ name: 'short scope', input: { scope: 'short' }, output: invalid },
		{
			name: 'cursor with continuation',
			input: { cursor: 'c', continuation: 'x' },
			output: invalid
		},
		{ name: 'blank cursor', input: { cursor: '' }, output: invalid },
		{ name: 'cursor over 512 chars', input: { cursor: 'x'.repeat(513) }, output: invalid }
	]);
});

test('first-pull-returns-a-full-snapshot', async () => {
	const { service } = setup();
	const response = service.pull(new URLSearchParams({ scope }));
	expect(response.status).toBe(200);
	expect(response.headers.get('cache-control')).toBe('private, no-store');
	const body = await response.json();
	expect(body.kind).toBe('snapshot');
	expect(body.partial).toBe(true);
	expect(body.continuation).toBeNull();
	expect(body.requestContinuation).toBeNull();
	expect(body.hubTime).toBe('2026-11-21T10:00:00.000Z');
	expect(typeof body.cursor).toBe('string');
	expect(typeof body.snapshotId).toBe('string');
	expect(body.rows).toHaveLength(1);
	expect(body.rows[0]).toMatchObject({ id: 'item1', title: 'Task one', status: 'open' });
	record('first-pull-returns-a-full-snapshot', [
		{
			name: 'first pull',
			input: { scope },
			output: { kind: 'snapshot', partial: true, rows: [{ id: 'item1', title: 'Task one' }] }
		}
	]);
});

test('delta-pull-returns-changes-after-the-cursor', async () => {
	const { store, service } = setup();
	const first = await pull(service, { scope });
	const empty = await pull(service, { scope, cursor: first.cursor });
	expect(empty.kind).toBe('delta');
	expect(empty.requestCursor).toBe(first.cursor);
	expect(empty.operations).toEqual([]);
	expect(empty.hasMore).toBe(false);
	expect(empty.partial).toBe(true);
	expect(empty.hubTime).toBe('2026-11-21T10:00:00.000Z');
	store.appendLocal({ itemId: 'item1', fields: { title: 'Task renamed' } });
	const changed = await pull(service, { scope, cursor: first.cursor });
	expect(changed.kind).toBe('delta');
	expect(changed.operations).toHaveLength(1);
	expect(changed.operations[0]).toMatchObject({ id: 'item1', row: { title: 'Task renamed' } });
	expect(typeof changed.cursor).toBe('string');
	expect(changed.cursor).not.toBe(first.cursor);
	record('delta-pull-returns-changes-after-the-cursor', [
		{
			name: 'pull before edit',
			input: { scope, cursor: 'first' },
			output: { kind: 'delta', operations: [], hasMore: false, partial: true }
		},
		{
			name: 'pull after rename',
			input: { scope, cursor: 'first' },
			output: { kind: 'delta', operations: [{ id: 'item1', row: { title: 'Task renamed' } }] }
		}
	]);
});

const unknownContinuation = '00000000-0000-4000-8000-000000000000:5';
const reset = (reason: string) => ({ kind: 'reset', reason });

test('stale-cursors-and-continuations-reset', async () => {
	const { service } = setup();
	const first = await pull(service, { scope });
	const forged = await pull(service, { scope, cursor: 'bogus' });
	const otherScope = await pull(service, { scope: 'b'.repeat(64), cursor: first.cursor });
	const unknown = await pull(service, { scope, continuation: unknownContinuation });
	expect(forged).toEqual(reset('cursor'));
	expect(otherScope).toEqual(reset('cursor'));
	expect(unknown).toEqual(reset('snapshot'));
	record('stale-cursors-and-continuations-reset', [
		{ name: 'forged cursor', input: { cursor: 'bogus' }, output: reset('cursor') },
		{ name: 'other scope cursor', input: { scope: 'b' }, output: reset('cursor') },
		{
			name: 'unknown continuation',
			input: { continuation: unknownContinuation },
			output: reset('snapshot')
		}
	]);
});

test('large-snapshot-pages-through-a-continuation', async () => {
	const { store, service } = setup();
	for (let i = 0; i < 100; i += 1) {
		const itemId = `item-${String(i).padStart(3, '0')}`;
		store.appendLocal({ itemId, fields: { title: `T${i}`, status: 'open' } });
	}
	const first = await pull(service, { scope });
	expect(first.rows).toHaveLength(100);
	expect(first.cursor).toBeNull();
	expect(first.continuation).toBe(`${first.snapshotId}:100`);
	const second = await pull(service, { scope, continuation: first.continuation });
	expect(second.kind).toBe('snapshot');
	expect(second.rows).toHaveLength(1);
	expect(second.requestContinuation).toBe(`${first.snapshotId}:100`);
	expect(typeof second.cursor).toBe('string');
	expect(second.continuation).toBeNull();
	const zero = await pull(service, { scope, continuation: `${first.snapshotId}:0` });
	const pastEnd = await pull(service, { scope, continuation: `${first.snapshotId}:101` });
	expect(zero).toEqual(reset('snapshot'));
	expect(pastEnd).toEqual(reset('snapshot'));
	record('large-snapshot-pages-through-a-continuation', [
		{ name: 'first page', input: { scope }, output: { rows: 100, continuation: 'snapshot:100' } },
		{
			name: 'second page',
			input: { continuation: 'snapshot:100' },
			output: { rows: 1, continuation: null }
		},
		{ name: 'offset 0', input: { continuation: 'snapshot:0' }, output: reset('snapshot') },
		{ name: 'offset 101', input: { continuation: 'snapshot:101' }, output: reset('snapshot') }
	]);
});

test('writer-exists-only-with-a-grant', () => {
	const { store, service } = setup();
	expect(service.writer).toBeUndefined();
	const granted = new TrackerPhoneReplicaService(store, () => now, {
		device: 'phone-1',
		token: 't'.repeat(32)
	});
	expect(granted.writer).toBeInstanceOf(PhoneReplicaWriteService);
	record('writer-exists-only-with-a-grant', [
		{ name: 'no grant', input: {}, output: { writer: null } },
		{
			name: 'with grant',
			input: { device: 'phone-1' },
			output: { writer: 'PhoneReplicaWriteService' }
		}
	]);
});
