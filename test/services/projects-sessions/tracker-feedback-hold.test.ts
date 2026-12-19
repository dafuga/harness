import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerDispatcherService } from '../../../src/services/agents-providers/TrackerDispatcherService';
import type { TrackerDispatchEvent } from '../../../src/services/agents-providers/TrackerDispatcherService.types';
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

async function runningItem() {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const { store, items } = stallRetroRuntime(database, Date.now);
	const repository = new TrackerDispatchRepository(store);
	const dispatcher = new TrackerDispatcherService(repository, fixturePolicy(Date.now));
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
