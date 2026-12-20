import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { verifyDeclinedHostTransfer } from '../../support/trackerDueLaunchFixture';
import type { TrackerDispatchRunner } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { trackerHostRunner } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostRunner';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import type { TrackerHostLaunchPort } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import {
	dispatcherFixture,
	fixturePolicy,
	primary,
	runFixture,
	sampleId
} from '../../support/trackerDispatcherFixture';

const signal = new AbortController().signal;
const noon = Date.parse('2026-11-25T12:00:00Z');
const minute = 60_000;

function launchRuntime(
	database: DatabaseSync,
	clock: { now: number },
	recoverDroppedSessions = false
) {
	const start = vi.fn<TrackerDispatchRunner['start']>(async ({ run, key }) => ({
		type: 'session',
		session: { key, id: run.item_id, state: 'live', startedAt: clock.now }
	}));
	const overdue = vi.fn();
	const observe = vi.fn<TrackerDispatchRunner['observe']>(async () => ({
		type: 'monitor',
		session: 'live'
	}));
	const runtime = new TrackerNativeRuntimeService(database, {
		node: primary,
		role: 'hub',
		now: () => clock.now,
		manualLaunch: true,
		dispatch: {
			policy: { ...fixturePolicy(() => clock.now), recoverDroppedSessions },
			runner: {
				start,
				overdue,
				observe
			}
		}
	});
	return { runtime, start, overdue, observe };
}

const itemId = 'live000001';

function seed(runtime: TrackerNativeRuntimeService) {
	runtime.store.appendLocal({
		itemId,
		fields: {
			title: itemId,
			kind: 'task',
			status: 'open',
			project: 'harness',
			computer: primary,
			auto: 'live-token',
			launch_source: 'manual',
			launch_target: primary
		}
	});
}

function runRows(database: DatabaseSync) {
	return database.prepare('SELECT attempt, state, outcome FROM runs ORDER BY id').all();
}

test.each([
	{ session: 'exited', recover: false, outcome: 'failed' },
	{ session: 'exited', recover: true, outcome: 'failed' },
	{ session: 'lost', recover: true, outcome: 'abandoned' }
] as const)(
	'reports an overdue live run and handles $session with recovery=$recover',
	async ({ session, recover, outcome }) => {
		const database = new DatabaseSync(':memory:');
		const clock = { now: noon };
		const { runtime, start, overdue, observe } = launchRuntime(database, clock, recover);
		try {
			seed(runtime);
			await runtime.scheduler!.tick(signal);
			const startItem = await runtime.items.handle(
				new Request(`http://tracker-fixture.invalid/items/${itemId}/start`, { method: 'POST' })
			);
			expect(startItem.status).toBe(200);
			clock.now += 600 * minute;
			await runtime.scheduler!.tick(signal);
			expect(start).toHaveBeenCalledTimes(1);
			expect(runRows(database)).toEqual([{ attempt: 1, state: 'running', outcome: null }]);
			expect(overdue).toHaveBeenCalledWith(
				expect.objectContaining({ item_id: itemId }),
				'ran past the 480 min cap; its session is still alive'
			);
			observe.mockResolvedValue({ type: 'monitor', session, exitCode: 1 });
			await runtime.scheduler!.tick(signal);
			expect(runRows(database)[0]).toMatchObject({ state: 'finished', outcome });
			const retros = () => new TrackerItemReadRepository(database).list({ parent: itemId });
			if (recover) {
				expect(retros(), 'the watchdog owns escalation while recovery is pending').toEqual([]);
				runtime.store.appendLocal({
					itemId,
					fields: {
						status: 'blocked',
						blocked_reason: 'Tracker recovery: relaunch budget exhausted.'
					}
				});
			}
			expect(retros()).toMatchObject([
				{
					title: `Retro: ${itemId}`,
					notes: expect.stringContaining(
						recover ? 'relaunch budget exhausted' : 'session exited without tracker done'
					)
				}
			]);
		} finally {
			database.close();
		}
	}
);

test('the host raises one Chief of Staff alert for an overdue run', async () => {
	const database = new DatabaseSync(':memory:');
	const { runtime } = launchRuntime(database, { now: noon });
	try {
		seed(runtime);
		const driver: TrackerHostLaunchPort = {
			inspect: async () => [],
			start: async () => ({ status: 'pending' })
		};
		const { runner } = trackerHostRunner(runtime.store, driver, () => undefined, {
			now: () => noon
		});
		const { run } = await runFixture(dispatcherFixture());
		const overdue = { ...run, item_id: itemId };
		runner.overdue(overdue, 'fixture is overdue');
		runner.overdue(overdue, 'fixture is overdue');
		expect(Object.values(readWatchdogAlerts(runtime.store))).toMatchObject([
			{ kind: 'overdue', item_id: itemId },
			{ kind: 'session-stall', item_id: itemId }
		]);
		expect(
			runtime.store.database.prepare('SELECT text FROM item_notes WHERE item_id = ?').all(itemId)
		).toEqual([
			{
				text: `watchdog overdue: Run #${run.id} fixture is overdue. Owner: Chief of Staff. Recheck deadline: ${new Date(noon + 30 * 60_000).toISOString()}. No retry is queued. Check the session, or end it with \`tracker stop live00\`.`
			}
		]);
	} finally {
		database.close();
	}
});

test.each(['unlaunch', 'unlaunch-never'])(
	'%s cancels a queued run in the same write',
	async (verb) => {
		const database = new DatabaseSync(':memory:');
		const clock = { now: noon };
		const { runtime, start } = launchRuntime(database, clock);
		start.mockResolvedValueOnce({ type: 'startup-failed', reason: 'fixture start failure' });
		try {
			seed(runtime);
			await runtime.scheduler!.tick(signal);
			expect(runRows(database)).toEqual([
				{ attempt: 1, state: 'finished', outcome: 'abandoned' },
				{ attempt: 2, state: 'queued', outcome: null }
			]);
			const response = await runtime.items.handle(
				new Request(`http://tracker-fixture.invalid/items/${itemId}/${verb}`, {
					method: 'POST',
					body: '{}'
				})
			);
			expect(response.status).toBe(200);
			expect(
				database.prepare('SELECT state, outcome, failure_reason FROM runs WHERE attempt = 2').get()
			).toEqual({
				state: 'finished',
				outcome: 'abandoned',
				failure_reason: 'launch cancelled before startup'
			});
			expect(new TrackerItemReadRepository(database).list({ parent: itemId })).toMatchObject([
				{ title: `Retro: ${itemId}`, notes: expect.stringContaining('fixture start failure') }
			]);
		} finally {
			database.close();
		}
	}
);

test('pending human review suppresses an ETA stall until the hard cap', async () => {
	const fixture = dispatcherFixture({
		policy: { defaultEtaMinutes: 8, stallMinutes: 2, maxRunMinutes: 10 }
	});
	const { run } = await runFixture(fixture);
	const { service, advance, changeItem } = fixture;
	const monitor = { type: 'monitor', session: 'live', idleReview: true } as const;
	changeItem({ awaitingAnswer: true, due: new Date(run.started_at! + minute).toISOString() });
	advance(5 * 60_000);
	expect(await service.record(sampleId, run, monitor)).toEqual({
		status: 'held',
		reason: 'run still active'
	});
	changeItem({ awaitingAnswer: false });
	expect(await service.record(sampleId, run, monitor)).toMatchObject({
		status: 'held',
		reason: expect.stringContaining('stalled past its due time')
	});
	advance(6 * 60_000);
	expect(await service.record(sampleId, run, monitor)).toEqual({
		status: 'held',
		reason: 'ran past the 10 min cap; its session is still alive'
	});
});

const declinedHostReason =
	'Tracker host declined the reserved launch (Antigravity sign-in or the requested model is unavailable on this host)';
const fallbackClaudeRung = { id: 'sonnet', cli: 'claude' as const, model: 'claude-sonnet-5-5' };
const geminiHydrogenPick = () => ({
	rung: { id: 'gemini', cli: 'gemini' as const, model: 'gemini-4-hydrogen' },
	kind: 'normal',
	reason: 'fixture'
});

test('declined launches retry with fallback model and move portable launches to alternate hosts', async () => {
	const database = new DatabaseSync(':memory:');
	const start = vi
		.fn<TrackerDispatchRunner['start']>()
		.mockResolvedValueOnce({ type: 'startup-failed', reason: declinedHostReason });
	const runtime = new TrackerNativeRuntimeService(database, {
		node: primary,
		role: 'hub',
		now: () => noon,
		manualLaunch: true,
		dispatch: {
			policy: fixturePolicy(() => noon, {
				pickModel: geminiHydrogenPick,
				retryModel: () => fallbackClaudeRung
			}),
			runner: { start, observe: async () => undefined }
		}
	});
	try {
		seed(runtime);
		await runtime.scheduler!.tick(signal);
		expect(
			database.prepare('SELECT attempt, state, outcome, cli FROM runs ORDER BY id').all()
		).toEqual([
			{ attempt: 1, state: 'finished', outcome: 'rejected', cli: 'gemini' },
			{ attempt: 2, state: 'queued', outcome: null, cli: 'claude' }
		]);
	} finally {
		database.close();
	}
	await verifyDeclinedHostTransfer(noon, signal);
});
