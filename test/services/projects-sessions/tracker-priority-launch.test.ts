import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerDispatcherService } from '../../../src/services/agents-providers/TrackerDispatcherService';
import { TrackerDispatchSchedulerService } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { assignTrackerLaunches } from '../../../src/services/projects-sessions/tracker-machine-service/assignTrackerLaunches';
import { trackerItemPriority } from '../../../src/utils/projects-sessions/trackerItemPriority';
import { fixturePolicy, primary } from '../../support/trackerDispatcherFixture';
import { fleet, peerNode } from '../../support/trackerFleetFixture';
import { resourceSample } from '../../support/trackerMachineFixture';

const signal = new AbortController().signal;
const baseTime = Date.parse('2026-12-05T18:00:00Z');

function seedPerHostItem(
	store: TrackerPersistenceService,
	setClock: (ms: number) => void,
	id: string,
	{ priority, notes, offsetMs }: { priority: string; notes: string; offsetMs: number }
) {
	setClock(baseTime + offsetMs);
	store.appendLocal({
		itemId: id,
		fields: {
			title: `${id} task`,
			kind: 'task',
			status: 'open',
			project: 'harness',
			priority,
			notes,
			auto: `tok-${id}`,
			launch_source: 'automatic',
			computer: primary,
			launch_target: primary
		}
	});
}

function seedPerHostQueue(store: TrackerPersistenceService, setClock: (ms: number) => void) {
	seedPerHostItem(store, setClock, 'a_low_899', {
		priority: 'low',
		notes: 'Part of #899',
		offsetMs: 1_000
	});
	seedPerHostItem(store, setClock, 'b_norm_none_old', {
		priority: 'normal',
		notes: 'Standalone fix',
		offsetMs: 2_000
	});
	seedPerHostItem(store, setClock, 'c_norm_899_old', {
		priority: 'normal',
		notes: 'Part of #899',
		offsetMs: 3_000
	});
	seedPerHostItem(store, setClock, 'd_norm_973', {
		priority: 'normal',
		notes: 'Part of #973',
		offsetMs: 4_000
	});
	seedPerHostItem(store, setClock, 'e_norm_899_new', {
		priority: 'normal',
		notes: 'Part of #899',
		offsetMs: 5_000
	});
	seedPerHostItem(store, setClock, 'f_high_other_map', {
		priority: 'high',
		notes: 'Part of #500',
		offsetMs: 6_000
	});
	seedPerHostItem(store, setClock, 'g_high_973', {
		priority: 'high',
		notes: 'Part of #973',
		offsetMs: 7_000
	});
	seedPerHostItem(store, setClock, 'z_urgent_none', {
		priority: 'urgent',
		notes: 'Hotfix',
		offsetMs: 8_000
	});
}

test('accepts high priority in validation and CLI requests', () => {
	expect(trackerItemPriority('high')).toBe('high');
	expect(nativeTrackerArgs(['priority', 'ap965s', 'high']).request).toEqual({
		method: 'POST',
		path: '/items/ap965s/priority',
		body: { priority: 'high' }
	});
});

test('per-host launch queue orders by item priority (urgent > high > normal > low), then map priority, then age', async () => {
	let clock = baseTime;
	const db = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(db, primary, { now: () => clock });
	const policy = fixturePolicy(() => clock, {
		mapPriority: ['dafuga/harness#899', 'dafuga/harness#973']
	});
	const repo = new TrackerDispatchRepository(store, { policy, now: () => clock });
	const started: string[] = [];
	const scheduler = new TrackerDispatchSchedulerService(
		repo,
		new TrackerDispatcherService(repo, policy),
		{
			policy,
			runner: {
				start: async ({ run, key }) => {
					started.push(run.item_id);
					return {
						type: 'session',
						session: { key, id: run.item_id, startedAt: clock, state: 'live' }
					};
				},
				observe: async () => undefined
			}
		}
	);
	try {
		seedPerHostQueue(store, (ms) => {
			clock = ms;
		});
		clock = baseTime + 10_000;
		for (let i = 0; i < 8; i++) {
			clock += 60_000;
			await scheduler.tick(signal);
		}
		expect(started).toEqual([
			'z_urgent_none',
			'g_high_973',
			'f_high_other_map',
			'c_norm_899_old',
			'e_norm_899_new',
			'd_norm_973',
			'b_norm_none_old',
			'a_low_899'
		]);
	} finally {
		db.close();
	}
});

function peerSample(now: number) {
	return {
		node: peerNode,
		at: new Date(now).toISOString(),
		cpu: { cores: 10, load_1m: 0.5, busy_pct: 5 },
		ram: { total_mb: 32768, available_mb: 24000, available_pct: 73 },
		disk: { free_gb: 200, free_pct: 50 },
		runner: {
			enabled: true,
			automatic_enabled: true,
			last_tick_at: new Date(now).toISOString(),
			last_error: null,
			capacity: { freeSlots: 2, projects: { harness: { freeGB: 200, freePct: 50 } } }
		}
	};
}

test('global launch queue (assignTrackerLaunches) orders by priority, configurable map priority, then age', () => {
	const nodes = fleet();
	try {
		const now = nodes.clock.at;
		nodes.hub.machines.repository.record(peerNode, resourceSample(now), now);
		const seedGlobal = (id: string, priority: string, notes: string, offsetMs: number) => {
			nodes.clock.at = now + offsetMs;
			nodes.hub.store.appendLocal({
				itemId: id,
				fields: {
					title: id,
					kind: 'task',
					status: 'open',
					project: 'harness',
					priority,
					notes,
					auto: `tok-${id}`,
					computer: 'auto',
					launch_target: 'auto'
				}
			});
		};
		seedGlobal('norm_none', 'normal', 'Independent work', 1_000);
		seedGlobal('low_899', 'low', 'Part of #899', 2_000);
		seedGlobal('high_973', 'high', 'Part of #973', 3_000);
		seedGlobal('high_custom', 'high', 'Part of #777', 4_000);

		nodes.clock.at = now + 10_000;
		assignTrackerLaunches(
			{ machines: nodes.hub.machines, now: () => nodes.clock.at, samples: () => [peerSample(now)] },
			{ mapPriority: ['dafuga/harness#777', 'dafuga/harness#973'] }
		);
		const assigned = nodes.hub.store.database
			.prepare('SELECT id FROM items WHERE launch_target = ? ORDER BY id')
			.all(peerNode) as { id: string }[];
		expect(assigned.map((row) => row.id)).toEqual(['high_973', 'high_custom']);
	} finally {
		nodes.close();
	}
});
