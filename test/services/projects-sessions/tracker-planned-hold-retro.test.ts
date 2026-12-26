import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test, vi } from 'vitest';
import { expect } from '../../verificationExpect';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import {
	trackerStallFields,
	stallAlertKind
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import type { TrackerDispatchRunner } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { fixturePolicy, primary } from '../../support/trackerDispatcherFixture';
import { sweepIdleWork, trackerDueLaunchAction } from '../../support/trackerDueLaunchFixture';

const now = Date.UTC(2026, 11, 21, 21, 45, 0);

function world() {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const runtime = stallRetroRuntime(db, () => now);
	const { store, items } = runtime;
	const seed = (id: string) =>
		store.appendLocal({
			itemId: id,
			fields: {
				title: `Task ${id}`,
				kind: 'task',
				project: 'harness',
				computer: 'daniel-primary-mbp'
			}
		});
	const block = async (id: string, body: object) => {
		const res = await items.handle(
			new Request(`http://tracker.fixture/items/${id}/block`, {
				method: 'POST',
				headers: { 'x-tracker-as': 'Chief of Staff' },
				body: JSON.stringify(body)
			})
		);
		expect(res.status).toBe(200);
	};
	const retros = async (id: string) =>
		(await (
			await items.handle(new Request(`http://tracker.fixture/items?status=all&parent=${id}`))
		).json()) as { id: string; title: string }[];
	const stallAlerts = (id: string) =>
		Object.values(readWatchdogAlerts(store)).filter(
			({ item_id, kind }) => item_id === id && kind === stallAlertKind
		);
	return { seed, block, retros, stallAlerts };
}

test('a planned hold blocked by Chief of Staff with a future recheck date creates no retro or stall alert', async () => {
	const w = world();
	w.seed('hold000001');
	const future = new Date(now + 4 * 60 * 60_000).toISOString();
	await w.block('hold000001', {
		reason: 'held until batch 1 finishes',
		owner: 'Chief of Staff',
		recheck: future
	});
	expect(await w.retros('hold000001')).toEqual([]);
	expect(w.stallAlerts('hold000001')).toEqual([]);
});

test('a block whose recheck date is already in the past still creates a retro', async () => {
	const w = world();
	w.seed('past000001');
	await w.block('past000001', {
		reason: 'held until batch 1 finishes',
		owner: 'Chief of Staff',
		recheck: new Date(now - 60_000).toISOString()
	});
	expect(await w.retros('past000001')).toHaveLength(1);
	expect(w.stallAlerts('past000001')).toHaveLength(1);
});

test('explicit planned-hold reasons like y4939v and q12nn3 create no retro or stall alert', async () => {
	const w = world();
	w.seed('y4939v6v0s');
	w.seed('q12nn3qs96');
	await w.block('y4939v6v0s', {
		reason: 'part of 70v4h3: the wiring step goes into the one-command build'
	});
	await w.block('q12nn3qs96', {
		reason: 'paused by Daniel: 70v4h3 takes these four pages over once the build command works'
	});
	expect(await w.retros('y4939v6v0s')).toEqual([]);
	expect(w.stallAlerts('y4939v6v0s')).toEqual([]);
	expect(await w.retros('q12nn3qs96')).toEqual([]);
	expect(w.stallAlerts('q12nn3qs96')).toEqual([]);
});

test('an unplanned block without a future recheck still creates a retro', async () => {
	const w = world();
	w.seed('real000001');
	await w.block('real000001', { reason: 'build failed with unhandled exception' });
	expect(await w.retros('real000001')).toHaveLength(1);
	expect(w.stallAlerts('real000001')).toHaveLength(1);
});

function feedbackRuntime() {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	let clock = now;
	const start = vi.fn<TrackerDispatchRunner['start']>(async ({ run, key }) => ({
		type: 'session',
		session: { key, id: run.item_id, state: 'live', startedAt: clock }
	}));
	const runtime = new TrackerNativeRuntimeService(db, {
		node: primary,
		role: 'hub',
		now: () => clock,
		manualLaunch: true,
		hostEffects: { watchdog: { chiefOfStaff: true, driver: '/usr/bin/false' } },
		dispatch: {
			policy: fixturePolicy(() => clock),
			scheduleDue: true,
			due: () => ({ enabled: true, paused: false, localDue: true }),
			runner: { start, observe: async () => undefined }
		}
	});
	return {
		runtime,
		start,
		advanceTo: (at: number) => {
			clock = at;
		}
	};
}

test('an expired park leaves overdue feedback work held until explicit resume', async () => {
	const { runtime, start, advanceTo } = feedbackRuntime();
	const id = 'feedback01';
	const reason = 'Awaiting design feedback. Chief of Staff can resume after review.';
	const hour = 60 * 60_000;
	const due = new Date(now + 26 * hour).toISOString();
	runtime.store.appendLocal({
		itemId: id,
		fields: {
			title: 'Review draft',
			kind: 'task',
			status: 'open',
			computer: primary,
			project: 'harness',
			due,
			parked_until: new Date(now + 24 * hour).toISOString(),
			schedule_off: 1,
			schedule_hold_reason: reason
		}
	});
	advanceTo(Date.parse(due) + 5 * 60_000);
	const signal = new AbortController().signal;
	await runtime.scheduler!.tick(signal);
	expect(start).not.toHaveBeenCalled();
	expect(await sweepIdleWork(runtime, id, signal)).toBeNull();
	const read = async (path: string) =>
		(
			await runtime.items.handle(
				new Request('http://tracker.fixture/items' + path, {
					headers: { 'x-tracker-as': 'Chief of Staff' }
				})
			)
		).json();
	expect(await read('/' + id)).toMatchObject({ due, schedule_hold: { reason, until: null } });
	runtime.store.appendLocal({
		itemId: id,
		fields: trackerStallFields('overdue', 'No active run', 'feedback-check')
	});
	expect(await read('?status=all&parent=' + id)).toEqual([]);
	const alerts = Object.values(readWatchdogAlerts(runtime.store));
	expect(alerts.filter((alert) => alert.item_id === id && alert.kind === stallAlertKind)).toEqual(
		[]
	);
	await trackerDueLaunchAction(runtime, id, 'schedule-on');
	await runtime.scheduler!.tick(signal);
	expect(start.mock.calls.map(([{ run }]) => [run.item_id, run.launch_source])).toEqual([
		[id, 'due']
	]);
});
