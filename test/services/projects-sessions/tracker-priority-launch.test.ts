import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerDispatcherService } from '../../../src/services/agents-providers/TrackerDispatcherService';
import { TrackerDispatchSchedulerService } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { assignTrackerLaunches } from '../../../src/services/projects-sessions/tracker-machine-service/assignTrackerLaunches';
import { trackerHostAdmission } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostAdmission';
import { trackerItemPriority } from '../../../src/utils/projects-sessions/trackerItemPriority';
import type { TrackerDispatchRunner } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { fixturePolicy, primary, secondary } from '../../support/trackerDispatcherFixture';
import { fleet, hubNode, peerNode } from '../../support/trackerFleetFixture';
import { resourceSample } from '../../support/trackerMachineFixture';

const signal = new AbortController().signal;
const baseTime = Date.parse('2026-12-05T18:00:00Z');

test('accepts high priority in validation and CLI requests', () => {
	expect(trackerItemPriority('high' as never)).toBe('high');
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
	} as never);
	const repo = new TrackerDispatchRepository(store, { policy, now: () => clock });
	const dispatcher = new TrackerDispatcherService(repo, policy);
	const started: string[] = [];
	const scheduler = new TrackerDispatchSchedulerService(repo, dispatcher, {
		policy,
		runner: {
			start: async ({ run, key }) => {
				started.push(run.item_id);
				return { type: 'session', session: { key, id: run.item_id, startedAt: clock, state: 'live' } };
			},
			observe: async () => undefined
		}
	});

	try {
		const seed = (
			id: string,
			{
				priority,
				notes,
				offsetMs
			}: { priority: string; notes: string; offsetMs: number }
		) => {
			clock = baseTime + offsetMs;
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
		};

		// Seed in reverse priority order with IDs whose alphabetical order is opposite the expected order
		seed('a_low_899', { priority: 'low', notes: 'Part of #899', offsetMs: 1_000 });
		seed('b_norm_none_old', { priority: 'normal', notes: 'Standalone fix', offsetMs: 2_000 });
		seed('c_norm_899_old', { priority: 'normal', notes: 'Part of #899', offsetMs: 3_000 });
		seed('d_norm_973', { priority: 'normal', notes: 'Part of #973', offsetMs: 4_000 });
		seed('e_norm_899_new', { priority: 'normal', notes: 'Part of #899', offsetMs: 5_000 });
		seed('f_high_other_map', { priority: 'high', notes: 'Part of #500', offsetMs: 6_000 });
		seed('g_high_973', { priority: 'high', notes: 'Part of #973', offsetMs: 7_000 });
		seed('z_urgent_none', { priority: 'urgent', notes: 'Hotfix', offsetMs: 8_000 });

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

test('global launch queue (assignTrackerLaunches) orders by priority, configurable map priority, then age', () => {
	const nodes = fleet();
	try {
		nodes.readings[hubNode] = { freeSlots: 0 };
		nodes.readings[peerNode] = { freeSlots: 2 };
		const now = nodes.clock.at;
		const sample = {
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
		nodes.hub.machines.repository.record(peerNode, resourceSample(now, { freeSlots: 2 }), now);

		const seedGlobal = (id: string, priority: string, notes: string, createdOffsetMs: number) => {
			nodes.clock.at = now + createdOffsetMs;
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
			{
				machines: nodes.hub.machines,
				now: () => nodes.clock.at,
				samples: () => [sample]
			},
			{ mapPriority: ['dafuga/harness#777', 'dafuga/harness#973'] } as never
		);

		const assigned = nodes.hub.store.database
			.prepare("SELECT id, launch_target FROM items WHERE launch_target = ? ORDER BY id")
			.all(peerNode) as { id: string; launch_target: string }[];
		expect(assigned.map((row) => row.id).sort()).toEqual(['high_973', 'high_custom']);
	} finally {
		nodes.close();
	}
});

test('urgent item preempts lowest-priority running item when host is full, never preempting live hand-off or Daniel ask', async () => {
	let clock = baseTime;
	const db = new DatabaseSync(':memory:');
	const runtime = new TrackerNativeRuntimeService(db, {
		node: primary,
		role: 'hub',
		now: () => clock,
		automaticEnabled: () => true,
		dispatch: {
			policy: {
				timezone: 'Europe/Lisbon',
				chooseHost: () => ({ node: primary, why: 'local' }),
				admit: trackerHostAdmission(
					new TrackerPersistenceService(db, primary, { now: () => clock }),
					{
						config: {
							maxConcurrent: 3,
							driver: '/bin/true',
							repositories: { harness: { repo: '/tmp/harness', platform: 'linux' } }
						},
						routeFor: () => ({ repo: '/tmp/harness', platform: 'linux' })
					}
				),
				pickModel: () => ({
					rung: { id: 'sol', cli: 'codex', model: 'gpt-6.2-sol' },
					kind: 'coding',
					reason: 'fixture'
				}),
				retryModel: () => null
			},
			runner: {
				start: vi.fn<TrackerDispatchRunner['start']>(async ({ run, key }) => ({
					type: 'session',
					session: {
						key,
						id: `sess-${run.item_id}`,
						tmux: `auto-${run.item_id.slice(0, 6)}-r${run.id}`,
						startedAt: clock,
						state: 'live'
					}
				})),
				stop: vi.fn(async () => true),
				observe: async () => undefined
			}
		}
	});

	try {
		const queue = (
			id: string,
			priority: string,
			extra: Record<string, unknown> = {}
		) => {
			clock += 1_000;
			runtime.store.appendLocal({
				itemId: id,
				fields: {
					title: id,
					kind: 'task',
					status: 'open',
					project: 'harness',
					priority,
					auto: `tok-${id}`,
					launch_source: 'automatic',
					computer: primary,
					launch_target: primary,
					...extra
				}
			});
		};

		// 3 slots: low with Daniel ask, low with live hand-off, normal eligible
		queue('ask_low001', 'low');
		clock += 65_000;
		await runtime.scheduler!.tick(signal);
		// Add a Daniel ask while running
		runtime.store.appendLocal({
			itemId: 'ask_low001',
			fields: { needs_daniel: 1, question: 'Should I proceed?' }
		});

		queue('hnd_low002', 'low');
		clock += 65_000;
		await runtime.scheduler!.tick(signal);
		// Mark live context handoff on hnd_low002
		const hndRun = runtime.dispatch ? db.prepare("SELECT id, tmux FROM runs WHERE item_id = 'hnd_low002'").get() as { id: number; tmux: string } : undefined;
		runtime.store.writeMeta({
			[`tracker_context_close:sess-hnd_low002`]: String(hndRun?.id ?? 2)
		});

		queue('norm_run03', 'normal');
		clock += 65_000;
		await runtime.scheduler!.tick(signal);

		// Verify all 3 slots are occupied
		expect(
			db.prepare("SELECT item_id, state FROM runs WHERE state = 'running' ORDER BY id").all()
		).toHaveLength(3);

		// Now queue an urgent item while host is full (3/3)
		queue('urg_item04', 'urgent');
		clock += 10_000;
		await runtime.scheduler!.tick(signal);

		// norm_run03 (lowest eligible, since ask_low001 has Daniel ask and hnd_low002 has live hand-off)
		// must be stopped + requeued, and urg_item04 must be running!
		const urgRuns = runtime.dispatch
			? (db.prepare("SELECT state FROM runs WHERE item_id = 'urg_item04'").all() as { state: string }[])
			: [];
		expect(urgRuns).toEqual([{ state: 'running' }]);

		const normRow = db
			.prepare("SELECT status, auto, schedule_off FROM items WHERE id = 'norm_run03'")
			.get() as { status: string; auto: string | null; schedule_off: number | null };
		expect(normRow.status).toBe('open');
		expect(normRow.auto).toBeTruthy();
		expect(normRow.schedule_off).toBeNull();

		// ask_low001 and hnd_low002 must remain running untouched
		const stillRunning = db
			.prepare("SELECT item_id FROM runs WHERE state = 'running' ORDER BY item_id")
			.all() as { item_id: string }[];
		expect(stillRunning.map((r) => r.item_id)).toEqual(['ask_low001', 'hnd_low002', 'urg_item04']);
	} finally {
		db.close();
	}
});
