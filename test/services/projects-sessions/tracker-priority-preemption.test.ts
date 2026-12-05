import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerHostAdmission } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostAdmission';
import type { TrackerDispatchRunner } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { primary } from '../../support/trackerDispatcherFixture';

const signal = new AbortController().signal;
const baseTime = Date.parse('2026-12-05T18:00:00Z');

function setupPreemptionRuntime(now: () => number) {
	const db = new DatabaseSync(':memory:');
	const runtime = new TrackerNativeRuntimeService(db, {
		node: primary,
		role: 'hub',
		now,
		automaticEnabled: () => true,
		dispatch: {
			policy: {
				timezone: 'Europe/Lisbon',
				chooseHost: () => ({ node: primary, why: 'local' }),
				admit: trackerHostAdmission(new TrackerPersistenceService(db, primary, { now }), {
					config: {
						maxConcurrent: 3,
						driver: '/bin/true',
						repositories: { harness: { repo: '/tmp/harness', platform: 'linux' } }
					},
					routeFor: () => ({ repo: '/tmp/harness', platform: 'linux' })
				}),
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
						startedAt: now(),
						state: 'live'
					}
				})),
				stop: vi.fn(async () => true),
				observe: async () => undefined
			}
		}
	});
	return { db, runtime };
}

function queueItem(runtime: TrackerNativeRuntimeService, id: string, priority: string) {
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
			launch_target: primary
		}
	});
}

test('urgent item preempts lowest-priority running item when host is full, never preempting live hand-off or Daniel ask', async () => {
	let clock = baseTime;
	const { db, runtime } = setupPreemptionRuntime(() => clock);
	try {
		queueItem(runtime, 'ask_low001', 'low');
		clock += 65_000;
		await runtime.scheduler!.tick(signal);
		runtime.store.appendLocal({
			itemId: 'ask_low001',
			fields: { needs_daniel: 1, question: 'Should I proceed?' }
		});

		queueItem(runtime, 'hnd_low002', 'low');
		clock += 65_000;
		await runtime.scheduler!.tick(signal);
		const hndRun = db.prepare("SELECT id FROM runs WHERE item_id = 'hnd_low002'").get() as {
			id: number;
		};
		runtime.store.writeMeta({ [`tracker_context_close:sess-hnd_low002`]: String(hndRun.id) });

		queueItem(runtime, 'norm_run03', 'normal');
		clock += 65_000;
		await runtime.scheduler!.tick(signal);
		expect(db.prepare("SELECT item_id FROM runs WHERE state = 'running'").all()).toHaveLength(3);

		queueItem(runtime, 'urg_item04', 'urgent');
		clock += 10_000;
		await runtime.scheduler!.tick(signal);

		expect(db.prepare("SELECT state FROM runs WHERE item_id = 'urg_item04'").all()).toEqual([
			{ state: 'running' }
		]);
		expect(
			db.prepare("SELECT status, schedule_off FROM items WHERE id = 'norm_run03'").get()
		).toEqual({ status: 'open', schedule_off: null });
		const stillRunning = db
			.prepare("SELECT item_id FROM runs WHERE state = 'running' ORDER BY item_id")
			.all() as { item_id: string }[];
		expect(stillRunning.map((r) => r.item_id)).toEqual(['ask_low001', 'hnd_low002', 'urg_item04']);
	} finally {
		db.close();
	}
});
