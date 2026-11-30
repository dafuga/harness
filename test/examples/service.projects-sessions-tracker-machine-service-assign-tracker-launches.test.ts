import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { ensureTrackerRunSchema } from '../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { assignTrackerLaunches } from '../../src/services/projects-sessions/tracker-machine-service/assignTrackerLaunches';
import type { TrackerPlacementReservation } from '../../src/services/projects-sessions/tracker-machine-service/trackerLaunchPlacement.types';

const unit = 'service.projects-sessions-tracker-machine-service-assign-tracker-launches';
const symbol = 'assignTrackerLaunches';
const evidence = 'examples-cases';
const iso = (ms: number) => new Date(ms).toISOString();
const now = Date.parse('2026-11-16T12:00:00Z');
const harborFields = { title: 'Write the docs', project: 'harbor', auto: 'tok', status: 'open' };

function makeStore() {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const store = new TrackerPersistenceService(database, 'hub', { now: () => now });
	ensureTrackerRunSchema(database);
	return store;
}

function sample(node: string, freeSlots = 2) {
	return {
		node,
		at: iso(now),
		runner: {
			enabled: true,
			last_error: null,
			last_tick_at: iso(now),
			capacity: { freeSlots, projects: { harbor: { freeGB: 100, freePct: 40 } } }
		}
	};
}

function noteText(store: TrackerPersistenceService, itemId: string): string {
	const rows = store.database
		.prepare('SELECT text FROM item_notes WHERE item_id = ?')
		.all(itemId) as { text: string }[];
	return rows.map(({ text }) => text).join('\n');
}

function placement(node: string) {
	return {
		ranked: [{ node, fits: true, reasons: ['r'] }],
		needs_cores: 0.25,
		needs_ram_gb: 2
	};
}

function makeView(
	store: TrackerPersistenceService,
	place: ReturnType<typeof vi.fn>,
	node = 'harbor-mbp-2'
) {
	return {
		machines: { store, place } as never,
		now: () => now,
		samples: () => [sample(node)]
	};
}

test('hands an unassigned launch to a peer', () => {
	const store = makeStore();
	store.appendLocal({ itemId: 'item123456', fields: { ...harborFields } });
	const place = vi.fn(() => placement('harbor-mbp-2'));
	assignTrackerLaunches(makeView(store, place));
	const row = store.database
		.prepare('SELECT computer, launch_target FROM items WHERE id = ?')
		.get('item123456') as { computer: string; launch_target: string };
	const notes = noteText(store, 'item123456');
	expect(row).toEqual({ computer: 'harbor-mbp-2', launch_target: 'harbor-mbp-2' });
	expect(notes).toContain('auto-launch: assigned to harbor-mbp-2 (');
	recordExampleCases(
		{
			unitId: unit,
			symbol,
			state: 'hands-an-unassigned-launch-to-a-peer',
			evidence,
			file: 'hands-an-unassigned-launch-to-a-peer.json'
		},
		[{ name: 'peer receives the launch', input: 'item123456', output: row }]
	);
});

test('keeps a launch the hub should run itself', () => {
	const store = makeStore();
	store.appendLocal({ itemId: 'item123456', fields: { ...harborFields } });
	const place = vi.fn(() => placement('hub'));
	const before = store.maxSeq();
	assignTrackerLaunches(makeView(store, place, 'hub'));
	const row = store.database
		.prepare('SELECT computer, launch_target FROM items WHERE id = ?')
		.get('item123456') as { computer: string | null; launch_target: string | null };
	expect(row.computer).toBeNull();
	expect(row.launch_target === null || row.launch_target === 'auto').toBe(true);
	expect(noteText(store, 'item123456')).not.toContain('auto-launch');
	expect(store.maxSeq()).toBe(before);
	recordExampleCases(
		{
			unitId: unit,
			symbol,
			state: 'keeps-a-launch-the-hub-should-run-itself',
			evidence,
			file: 'keeps-a-launch-the-hub-should-run-itself.json'
		},
		[{ name: 'hub keeps the launch', input: 'item123456', output: null }]
	);
});

test('considers only unassigned auto items', () => {
	const store = makeStore();
	store.appendLocal({
		itemId: 'item-boxed',
		fields: { ...harborFields, title: 'Boxed', computer: 'box' }
	});
	store.appendLocal({
		itemId: 'item-noauto',
		fields: { title: 'No auto', project: 'harbor', status: 'open' }
	});
	store.appendLocal({
		itemId: 'item-finished',
		fields: { title: 'Finished', project: 'harbor', auto: 'tok', status: 'done' }
	});
	const place = vi.fn(() => placement('harbor-mbp-2'));
	const before = store.maxSeq();
	assignTrackerLaunches(makeView(store, place));
	expect(place).not.toHaveBeenCalled();
	expect(store.maxSeq()).toBe(before);
	recordExampleCases(
		{
			unitId: unit,
			symbol,
			state: 'skips-items-that-are-already-assigned-or-started',
			evidence,
			file: 'skips-items-that-are-already-assigned-or-started.json'
		},
		[
			{
				name: 'filtered items are skipped',
				input: ['item-boxed', 'item-noauto', 'item-finished'],
				output: null
			}
		]
	);
});

test('reservations accumulate across launches', () => {
	const store = makeStore();
	store.appendLocal({ itemId: 'item123456', fields: { ...harborFields } });
	store.appendLocal({ itemId: 'item654321', fields: { ...harborFields } });
	const seen: Map<string, TrackerPlacementReservation>[] = [];
	const place = vi.fn((req: { reserved?: ReadonlyMap<string, TrackerPlacementReservation> }) => {
		seen.push(new Map(req.reserved));
		return placement('harbor-mbp-2');
	});
	assignTrackerLaunches(makeView(store, place));
	expect(place).toHaveBeenCalledTimes(2);
	expect(seen[0].size).toBe(0);
	expect(seen[1].get('harbor-mbp-2')).toEqual({ cores: 0.25, ramGB: 2, sessions: 1 });
	recordExampleCases(
		{
			unitId: unit,
			symbol,
			state: 'reservations-accumulate-across-launches',
			evidence,
			file: 'reservations-accumulate-across-launches.json'
		},
		[{ name: 'second launch sees reserved', input: 'two launches', output: { sessions: 1 } }]
	);
});
