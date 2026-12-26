import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerDispatcherService } from '../../../src/services/agents-providers/TrackerDispatcherService';
import type { TrackerDispatchEvent } from '../../../src/services/agents-providers/TrackerDispatcherService.types';
import { sweepDependencyWaits } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDependencyWaits';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { trackerTerminalStall } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import {
	fixturePolicy,
	liveEvidence,
	recorded,
	sampleToken,
	started
} from '../../support/trackerDispatcherFixture';
import {
	verifyHubReceivesUnconfirmedStopDelivery,
	verifyOperatorStopRetainsHoldWithoutRetro,
	verifyReorderedHoldAndLostRunRetro
} from '../../support/trackerOperatorStopFixture';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';

const itemId = 'holditem01';
const session = 'tracker-run-1@daniel-primary-mbp';
const feedback = "waiting on Daniel's comments on the prototype";
const live = { type: 'monitor', session: 'live' } as const;
const lost = { type: 'monitor', session: 'lost' } as const;

test.each([live, lost])(
	'a held feedback wait ($session session) creates no retro and no relaunch',
	async (monitor) => {
		const world = await runningItem();
		expect(await world.post('block', { reason: feedback })).toMatchObject({
			status: 'blocked',
			blocked_reason: null,
			review_status: expect.any(String)
		});
		const run = await world.observe(monitor);
		expect(run).toMatchObject({ outcome: 'blocked', failure_reason: 'held for an answer' });
		expect(await world.retros()).toEqual([]);
		expect(world.runs()).toHaveLength(1);
	}
);

test('a held wait still creates no retro when the hub reads the report after the answer', async () => {
	const world = await runningItem();
	await world.post('block', { reason: feedback });
	const run = await world.observe(live);
	await world.post('answer', { answer: 'Wait for comments.' }, 'Chief of Staff');
	expect(await world.post('show')).toMatchObject({ status: 'blocked', needs_daniel: false });
	world.store.appendLocal({ itemId, fields: { ...trackerTerminalStall(run) } });
	expect(await world.retros()).toEqual([]);
});

test.each([
	{ owner: undefined, minutes: 30 },
	{ owner: 'Review lead', minutes: 5 }
])('pilot review keeps its owner and reminds once after $minutes minutes', async ({ owner, minutes }) => {
	const at = Date.parse('2026-12-25T09:55:03Z');
	const world = await runningItem(() => at);
	const reason = 'waiting on Chief of Staff check of first 10 items';
	const due = at + minutes * 60_000;
	const recheck = owner ? new Date(due).toISOString() : undefined;
	await world.post('block', { reason, owner, recheck });
	const run = await world.observe(live);
	expect(run).toMatchObject({ outcome: 'blocked', failure_reason: reason });
	world.store.appendLocal({ itemId, fields: { ...trackerTerminalStall({ ...run, id: 835 }) } });
	expect(await world.retros()).toEqual([]);
	const reminders = () => Object.values(readWatchdogAlerts(world.store));
	sweepDependencyWaits(world.store, due - 1);
	expect(reminders()).toEqual([]);
	sweepDependencyWaits(world.store, due);
	sweepDependencyWaits(world.store, due + 1);
	expect(reminders()).toMatchObject([
		{ at: due, reason: expect.stringContaining(owner ?? 'Chief of Staff') }
	]);
	expect(await world.post('show')).toMatchObject({ status: 'blocked', blocked_reason: reason });
	expect(world.runs()).toHaveLength(1);
	world.store.appendLocal({
		itemId,
		fields: { schedule_off: 1, schedule_hold_reason: 'Automatic launch paused by operator' }
	});
	expect(await world.post('unblock', { note: 'Pilot approved' }, 'Chief of Staff')).toMatchObject({
		schedule_off: true,
		schedule_hold: { reason: 'Automatic launch paused by operator' }
	});
	expect(world.runs()).toHaveLength(1);
	expect(await world.retros()).toEqual([]);
});

test('a blocked run that nothing explains still creates a retro', async () => {
	const world = await runningItem();
	world.store.appendLocal({ itemId, fields: { status: 'blocked' } });
	expect(await world.observe(live)).toMatchObject({ failure_reason: 'run blocked' });
	expect(await world.retros()).toMatchObject([
		{ title: 'Retro: Synthetic prototype', notes: expect.stringContaining('run blocked') }
	]);
});

test('confirmed operator stop with explicit schedule hold retains the hold and creates no retro', () =>
	verifyOperatorStopRetainsHoldWithoutRetro(itemId));

test('replicated or reordered schedule-hold blocks create no retro while unexplained lost runs still create one', () =>
	verifyReorderedHoldAndLostRunRetro());

test('unconfirmed stop-message delivery on a spoke reaches Chief of Staff on the hub as actionable, deduped, and not confirmed stopped', () =>
	verifyHubReceivesUnconfirmedStopDelivery());

async function runningItem(now = Date.now) {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const { store, items } = stallRetroRuntime(database, now);
	const repository = new TrackerDispatchRepository(store);
	const dispatcher = new TrackerDispatcherService(repository, fixturePolicy(now));
	store.appendLocal({
		itemId,
		fields: { title: 'Synthetic prototype', kind: 'task', status: 'open' }
	});
	await dispatcher.request(itemId, { source: 'manual', token: sampleToken });
	const reservation = started(await dispatcher.claim(itemId, sampleToken));
	const { run } = recorded(
		await dispatcher.record(itemId, reservation.run, {
			type: 'session',
			session: liveEvidence(reservation)
		})
	);
	store.appendLocal({ itemId, fields: { status: 'in_progress' } });
	const read = async (path: string, init?: RequestInit) =>
		(await items.handle(new Request(`http://tracker.fixture/items${path}`, init))).json();
	return {
		store,
		runs: () => repository.readSnapshot(itemId).runs,
		retros: () => read(`?status=all&parent=${itemId}`),
		observe: async (event: TrackerDispatchEvent) =>
			recorded(await dispatcher.record(itemId, run, event)).run,
		post: (verb: string, body?: object, actor = session) =>
			verb === 'show'
				? read(`/${itemId}`)
				: read(`/${itemId}/${verb}`, {
						method: 'POST',
						headers: { 'x-tracker-as': actor },
						body: JSON.stringify(body ?? {})
					})
	};
}
