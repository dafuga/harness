import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, onTestFinished, test, vi } from 'vitest';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import type { TrackerWireValue } from '../../../src/services/projects-sessions/TrackerHubSyncService.types';
import type { TrackerSpokeRequest } from '../../../src/services/projects-sessions/TrackerSpokeSyncService.types';
import { composeTrackerLinks } from '../../../src/services/projects-sessions/tracker-native-runtime-service/nativeTrackerLinks';
import { trackerTaskTable } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerTaskTable';

const start = Date.parse('2026-12-25T12:00:00Z');
const minute = 60_000;
const v1 = {
	table: { deploy: 'sonnet:high' },
	set_at: 10,
	version: 1,
	hash: 'h1',
	operation: 'o1'
};
const applied = { version: 1, hash: 'h1', operation: 'o1', status: 'applied', node: 'spoke' };

/** A hub that answers every pull with `hub.table` and every receipt with `hub.answer`. */
function fakeHub() {
	const receipts: TrackerSpokeRequest[] = [];
	const hub = {
		table: v1 as TrackerWireValue,
		answer: async (): Promise<unknown> => ({ ok: true }),
		pulls: 0
	};
	async function transport(request: TrackerSpokeRequest): Promise<unknown> {
		if (request.pathAndQuery === '/sync/model-status/receipt') {
			receipts.push(request);
			return hub.answer();
		}
		if (request.method === 'POST') return { ok: true, db_id: 'fixture-hub' };
		await delay(2);
		hub.pulls++;
		const due_policy = { task_table: hub.table };
		return { db_id: 'fixture-hub', hub: 'hub', last: 0, max: 0, ops: [], due_policy };
	}
	return { hub, receipts, transport };
}

/** A running computer synced with that hub. */
function computer(options: { nodeScoped?: boolean; link?: 'hub' | 'peer' } = {}) {
	const clock = { at: start };
	const { hub, receipts, transport } = fakeHub();
	const database = new DatabaseSync(':memory:');
	const runtime = new TrackerNativeRuntimeService(database, {
		node: 'spoke',
		role: 'spoke',
		now: () => clock.at,
		storage: { databaseId: () => 'fixture-spoke' }
	});
	const stop = new AbortController();
	const errors = vi.fn();
	const [loop] = composeTrackerLinks(runtime.store, {
		node: 'spoke',
		role: 'spoke',
		now: () => clock.at,
		storage: { databaseId: () => 'fixture-spoke' },
		links: [
			{
				secret: 'synthetic-spoke-key',
				nodeScoped: options.nodeScoped ?? true,
				link: options.link,
				onError: errors,
				transport
			}
		]
	});
	const running = loop.run(stop.signal);
	onTestFinished(async () => {
		stop.abort();
		await running;
		database.close();
	});
	return {
		clock,
		hub,
		receipts,
		errors,
		sent: () => receipts.map(({ body }) => JSON.parse(body!) as unknown),
		table: () => trackerTaskTable(runtime.store, undefined, clock.at),
		/** Wait for pulls that started after this call. */
		pulls: (count = 3) => {
			const target = hub.pulls + count;
			return vi.waitFor(() => expect(hub.pulls).toBeGreaterThanOrEqual(target));
		}
	};
}

test('reports a table once it is stored, then only when it changes or an hour has passed', async () => {
	const { clock, hub, receipts, sent, table, pulls } = computer();
	await pulls();
	expect(table()).toEqual(v1.table);
	expect(sent()).toEqual([applied]);
	clock.at += 59 * minute;
	await pulls();
	expect(receipts).toHaveLength(1);
	clock.at += minute;
	await pulls();
	expect(sent()).toEqual([applied, applied]);
	hub.table = { ...v1, set_at: 11, version: 2, hash: 'h2', operation: 'o2' };
	await pulls();
	expect(sent().at(-1)).toEqual({ ...applied, version: 2, hash: 'h2', operation: 'o2' });
});

test('signs every try anew and keeps pulling when the hub has no receipt route', async () => {
	const { clock, hub, receipts, errors, pulls } = computer();
	hub.answer = async () => Promise.reject(new Error('Tracker signed sync request failed: 404'));
	await pulls();
	expect(receipts).toHaveLength(1);
	clock.at += 5 * minute;
	await pulls();
	expect(receipts).toHaveLength(2);
	expect(receipts[1].body).toBe(receipts[0].body);
	expect(receipts[1].headers.authorization).not.toBe(receipts[0].headers.authorization);
	expect(errors).not.toHaveBeenCalled();
});

test('a receipt without an answer holds back neither the pull nor a second receipt queue', async () => {
	const { hub, receipts, errors, pulls } = computer();
	hub.answer = () => new Promise(() => {});
	await pulls(5);
	expect(receipts).toHaveLength(1);
	expect(errors).not.toHaveBeenCalled();
});

test('says rejected for a table it cannot read and unconfirmed for one it did not take', async () => {
	const { hub, sent, table, pulls } = computer();
	await pulls();
	hub.table = { ...v1, table: { deploy: 7 }, set_at: 12, version: 2 };
	await pulls();
	expect(sent().at(-1)).toMatchObject({ version: 2, status: 'rejected' });
	hub.table = { ...v1, table: { deploy: 'opus:high' }, set_at: 9, version: 3 };
	await pulls();
	expect(sent().at(-1)).toMatchObject({ version: 3, status: 'unconfirmed' });
	hub.table = { ...v1, table: { deploy: 'opus:high', later: 'field' }, set_at: 13, version: 4 };
	await pulls();
	expect(sent().at(-1)).toMatchObject({ version: 4, status: 'unconfirmed' });
	expect(table()).toEqual({ deploy: 'opus:high' });
});

test.each([
	['an older hub that names no version', {}, { table: v1.table, set_at: 10 }],
	['a link on the shared key', { nodeScoped: false }, v1],
	['a peer link', { link: 'peer' as const }, v1]
])('sends nothing to %s', async (_name, options, table) => {
	const { hub, receipts, errors, pulls } = computer(options);
	hub.table = table;
	const before = receipts.length;
	await pulls();
	expect(receipts).toHaveLength(before);
	expect(errors).not.toHaveBeenCalled();
});
