import { DatabaseSync } from 'node:sqlite';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import type { TrackerMachineService } from '../../src/services/projects-sessions/TrackerMachineService';
import {
	checkTrackerOverloads,
	trackerOverloadAlertKind,
	trackerOverloadTitle
} from '../../src/services/projects-sessions/tracker-machine-service/trackerOverloadAlerts';
import type { TrackerOverloadState } from '../../src/repositories/projects-sessions/TrackerMachineRepository.types';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerMachineRow } from '../../src/utils/projects-sessions/trackerMachine.types';

const unitId = 'service.projects-sessions-tracker-machine-service-tracker-overload-alerts';
const symbol = 'checkTrackerOverloads';
const minute = 60_000;
const node = 'node-a';
const now = 1_000_000;
const idle: TrackerOverloadState = { over_since: null, calm_since: null, flagged_item: null };

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

function makeStore(): TrackerPersistenceService {
	return new TrackerPersistenceService(new DatabaseSync(':memory:'), 'hub');
}

function makeRow(status: TrackerMachineRow['status']): TrackerMachineRow {
	const reasons = status === 'overloaded' ? ['swap high'] : [];
	return {
		node,
		role: 'other',
		status,
		reasons,
		age_s: null,
		sample: null,
		remote_runs: 0,
		remote_run_refs: []
	};
}

function makeMachines(
	store: TrackerPersistenceService,
	row: TrackerMachineRow,
	state: TrackerOverloadState
) {
	const repository = { overloadState: vi.fn(() => state), saveOverloadState: vi.fn() };
	const machines = {
		store,
		rows: () => [row],
		repository,
		place: vi.fn()
	} as unknown as TrackerMachineService;
	return { machines, repository };
}

function countItems(store: TrackerPersistenceService, title: string): number {
	const row = store.database
		.prepare('SELECT count(*) AS count FROM items WHERE title = ? AND deleted = 0')
		.get(title) as { count: number };
	return row.count;
}

function raiseOverload(store: TrackerPersistenceService, at: number): string {
	const state = { over_since: at - 11 * minute, calm_since: null, flagged_item: null };
	const { machines, repository } = makeMachines(store, makeRow('overloaded'), state);
	checkTrackerOverloads(machines, at);
	return repository.saveOverloadState.mock.calls[0][1].flagged_item as string;
}

test('An offline row is skipped', () => {
	const { machines, repository } = makeMachines(makeStore(), makeRow('offline'), idle);
	checkTrackerOverloads(machines, now);
	expect(repository.overloadState).not.toHaveBeenCalled();
	expect(repository.saveOverloadState).not.toHaveBeenCalled();
	record('offline-computers-keep-their-state', [
		{
			name: 'an offline row reads no state and saves nothing',
			input: { status: 'offline', now },
			output: { overloadStateCalls: 0, saveCalls: 0 }
		}
	]);
});

test('A new overload records over_since but raises nothing yet', () => {
	const store = makeStore();
	const { machines, repository } = makeMachines(store, makeRow('overloaded'), idle);
	checkTrackerOverloads(machines, now);
	const saved = { over_since: now, calm_since: null, flagged_item: null };
	expect(repository.saveOverloadState).toHaveBeenCalledWith(node, saved);
	expect(countItems(store, trackerOverloadTitle(node))).toBe(0);
	record('first-overload-starts-the-clock', [
		{
			name: 'a first overload saves over_since and creates no item',
			input: { status: 'overloaded', now },
			output: { saved, items: 0 }
		}
	]);
});

test('After ten minutes an item and alert are created and linked', () => {
	const store = makeStore();
	const overSince = now - 11 * minute;
	const state = { over_since: overSince, calm_since: null, flagged_item: null };
	const { machines, repository } = makeMachines(store, makeRow('overloaded'), state);
	checkTrackerOverloads(machines, now);
	const rows = store.database
		.prepare("SELECT id, title FROM items WHERE title = 'Computer overloaded: node-a'")
		.all() as { id: string; title: string }[];
	expect(rows).toHaveLength(1);
	const saved = { over_since: overSince, calm_since: null, flagged_item: rows[0].id };
	expect(repository.saveOverloadState).toHaveBeenCalledWith(node, saved);
	expect(trackerOverloadTitle(node)).toBe('Computer overloaded: node-a');
	expect(trackerOverloadAlertKind).toBe('overload');
	const again = makeMachines(store, makeRow('overloaded'), saved);
	checkTrackerOverloads(again.machines, now);
	expect(countItems(store, trackerOverloadTitle(node))).toBe(1);
	record('sustained-overload-raises-one-item', [
		{
			name: 'a sustained overload creates one linked item and is not raised twice',
			input: { overSince, now },
			output: { items: rows.length, saved, alertKind: trackerOverloadAlertKind }
		}
	]);
});

test('A calm computer with no flagged item resets the state', () => {
	const { machines, repository } = makeMachines(makeStore(), makeRow('ok'), {
		over_since: 5,
		calm_since: null,
		flagged_item: null
	});
	checkTrackerOverloads(machines, now);
	expect(repository.saveOverloadState).toHaveBeenCalledWith(node, idle);
	record('calm-without-a-flag-clears-state', [
		{
			name: 'a calm computer without a flagged item clears its state',
			input: { status: 'ok', over_since: 5 },
			output: idle
		}
	]);
});

test('A flagged computer must stay calm ten minutes before the item closes', () => {
	const store = makeStore();
	const flagged = raiseOverload(store, now);
	const startCalm = makeMachines(store, makeRow('ok'), { ...idle, flagged_item: flagged });
	checkTrackerOverloads(startCalm.machines, 2_000_000);
	const started = { over_since: null, calm_since: 2_000_000, flagged_item: flagged };
	expect(startCalm.repository.saveOverloadState).toHaveBeenCalledWith(node, started);
	const finish = makeMachines(store, makeRow('ok'), {
		over_since: null,
		calm_since: now,
		flagged_item: flagged
	});
	checkTrackerOverloads(finish.machines, now + 10 * minute);
	expect(finish.repository.saveOverloadState).toHaveBeenCalledWith(node, idle);
	const item = new TrackerItemReadRepository(store.database).getStored(flagged);
	expect(item.status).toBe('done');
	expect(JSON.stringify(item.notes_log)).toContain('node-a back to ok for 10 min');
	record('calm-starts-then-completes-a-ten-minute-window', [
		{
			name: 'calm starts the window and saves calm_since',
			input: { flagged, now: 2_000_000 },
			output: started
		},
		{
			name: 'ten calm minutes close the flagged item with a note',
			input: { flagged, now: now + 10 * minute },
			output: { saved: idle, status: item.status }
		}
	]);
});
