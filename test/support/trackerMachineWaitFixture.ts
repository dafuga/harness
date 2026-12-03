import { DatabaseSync } from 'node:sqlite';
import { expect, vi } from 'vitest';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerDispatchRepository } from '../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { readWatchdogAlerts } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { trackerMachineWaitTick } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerMachineWaits';
import { fixturePolicy, primary, secondary } from './trackerDispatcherFixture';

export const incident = Date.parse('2026-11-27T20:01:00Z');
export const minute = 60_000;
export const request = 'd7508bd9-3147-449b-a2ce-0c8f5ab54e4e';
export const commit = '442'.padEnd(40, 'a');
export const itemId = 'hbmb8gtest';

const owner = 'Harness Coder';
const iso = (at: number) => new Date(at).toISOString();

export function capacityFixture(queuePath: string) {
	const db = new DatabaseSync(':memory:');
	const queue = new DatabaseSync(queuePath);
	queue.exec('CREATE TABLE requests(id TEXT PRIMARY KEY, request TEXT, result TEXT)');
	let at = incident;
	let samples: unknown[] = [];
	const clock = () => at;
	const start = vi.fn(async () => undefined);
	const runtime = new TrackerNativeRuntimeService(db, {
		node: primary,
		role: 'hub',
		now: clock,
		dispatch: { policy: fixturePolicy(clock), runner: { start, observe: async () => undefined } }
	});
	const { store } = runtime;
	const read = new TrackerItemReadRepository(db, clock);
	store.appendLocal({
		itemId,
		fields: { title: 'Verify PR 442', project: 'Harness', owner, status: 'in_progress' }
	});
	return {
		...fixtureActions(runtime),
		tick: trackerMachineWaitTick(
			{
				role: runtime.role,
				store,
				dispatch: runtime.dispatch,
				now: clock,
				machines: runtime.machines,
				fleetSamples: () => samples
			},
			queuePath
		)!,
		dispatch: (signal: AbortSignal) => runtime.scheduler!.tick(signal),
		item: () => read.getStored(itemId),
		lateAnswer: () => recordLateAnswer(runtime, (at += 2)),
		alerts: () => Object.values(readWatchdogAlerts(store)),
		start,
		at: (time: number) => {
			at = time;
		},
		sample: (freeSlots: number, time = at) => {
			samples = [fixtureSample(freeSlots, time)];
		},
		receipt: (patch: object = {}, input: object = {}) => writeReceipt(queue, patch, input),
		close: () => {
			queue.close();
			db.close();
		}
	};
}

export function fixtureSample(freeSlots: number, time: number) {
	return {
		node: secondary,
		at: iso(time),
		runner: {
			enabled: true,
			automatic_enabled: true,
			last_tick_at: iso(time),
			capacity: { freeSlots, projects: {} }
		}
	};
}

export function writeReceipt(queue: DatabaseSync, patch: object = {}, input: object = {}) {
	queue.prepare('INSERT OR REPLACE INTO requests VALUES (?, ?, ?)').run(
		request,
		JSON.stringify({
			id: request,
			commit,
			item: 'hbmb8g',
			exact: true,
			release: false,
			...input
		}),
		JSON.stringify({ status: 'passed', mode: 'focused', testedCommit: commit, ...patch })
	);
}

export function fixtureActions({ items, store }: TrackerNativeRuntimeService) {
	const block = async (body: object) =>
		items.handle(
			new Request(`http://fixture.local/items/${itemId}/block`, {
				method: 'POST',
				body: JSON.stringify(body)
			})
		);
	return {
		async block(checkHost = primary) {
			expect(
				(
					await block({
						machine_wait: {
							owner,
							launchHost: primary,
							nextCheck: iso(incident + minute),
							scope: 'focused',
							prerequisites: [
								{ kind: 'host-reachable', host: secondary },
								{ kind: 'runner-headroom', host: secondary },
								{ kind: 'check-receipt', host: checkHost, request, commit }
							]
						}
					})
				).status
			).toBe(200);
		},
		async hold(kind: keyof typeof holdFields | 'manual') {
			if (kind === 'manual') {
				expect((await block({ reason: 'Viewer still active' })).status).toBe(200);
				return;
			}
			store.appendLocal({ itemId, fields: holdFields[kind] });
		}
	};
}

function recordLateAnswer({ store }: TrackerNativeRuntimeService, at: number) {
	store.appendLocal({
		itemId,
		fields: {
			question: 'Approve the separate step?',
			answer: 'Approved',
			resolved: 1,
			needs_daniel: 0,
			answered_at: iso(at)
		}
	});
	store.appendLocal({ itemId, fields: { answer: 'Approved separately', answered_at: iso(at) } });
	return new TrackerDispatchRepository(store).readSnapshot(itemId).item?.answeredCurrentBlock;
}

const holdFields = {
	'next-step': { next_step: 'Waiting for a security decision' },
	'opt-out': { schedule_never: 1 },
	flag: { needs_daniel: 1, resolved: 0, question: 'Authorize the separate security step?' },
	'pending-launch': {
		auto: 'existing-queued-token',
		launch_source: 'manual',
		launch_target: primary
	}
};
