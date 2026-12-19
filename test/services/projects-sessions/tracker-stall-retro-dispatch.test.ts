import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test, vi } from 'vitest';
import { expect } from '../../verificationExpect';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerDispatcherService } from '../../../src/services/agents-providers/TrackerDispatcherService';
import { TrackerDispatchSchedulerService } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService';
import type { TrackerDispatchRunner } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { stallRetroDispatchHold } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallRetroDiscard';
import { fixturePolicy, primary } from '../../support/trackerDispatcherFixture';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';

const parentId = 'parent0001';
const retroId = 'retro00001';
const replayReason = 'waiting on 78yy21 (player plays clips with free voice)';
const genuineReason = 'The deployed gate failed twice. Waiting for the replay window.';
const staleReason = 'A fresh unexplained outage blocks the gate.';
const report = '46a8c455aaf7152409b4ec8c';
const cause = '9f2545d36f26165ee35db0ad';

test('an acknowledged expected wait discards the queued retro before dispatch', async () => {
	const world = await watcherWorld();
	await world.block(replayReason);
	expect(await world.retros()).toMatchObject([{ status: 'open' }]);
	await world.post('answer', { answer: 'CoS: expected wait on 78yy21.', by: 'Chief of Staff' });
	expect(await world.show(parentId)).toMatchObject({
		status: 'blocked',
		answer: 'CoS: expected wait on 78yy21.'
	});
	const [retro] = await world.retros();
	expect(retro).toMatchObject({
		status: 'ignored',
		auto: null,
		ignored_reason: expect.stringContaining('obsolete'),
		notes_log: expect.arrayContaining([
			expect.objectContaining({
				text: expect.stringContaining('Discarded obsolete stall report')
			})
		])
	});
});

test('a transient unblock followed by a re-block groups onto the same retro', async () => {
	const world = await watcherWorld();
	await world.block(genuineReason);
	const [retro] = await world.retros();
	await world.post('unblock');
	expect(await world.retros()).toMatchObject([{ id: retro.id, status: 'open' }]);
	await world.block('A new blocker: checkout verification failed.');
	expect(await world.retros()).toMatchObject([
		{
			id: retro.id,
			status: 'open',
			notes_log: expect.arrayContaining([
				expect.objectContaining({ text: expect.stringContaining('checkout verification failed') })
			])
		}
	]);
});

test('a genuine unresolved stall still escalates after an unrelated parent note', async () => {
	const world = await watcherWorld();
	await world.block(genuineReason);
	await world.post('note', { text: 'Still investigating the gate.' });
	expect(await world.retros()).toMatchObject([
		{ status: 'open', auto: expect.stringMatching(new RegExp(`^${primary}@`)) }
	]);
});

test('a stale expected-wait answer from before the block does not suppress a new stall', async () => {
	const world = await watcherWorld();
	await world.post('answer', { answer: 'CoS: expected wait on 78yy21.', by: 'Chief of Staff' });
	await world.block(staleReason);
	expect(await world.retros()).toMatchObject([{ status: 'open' }]);
});

test('a post-block answer that does not accept the wait keeps the retro', async () => {
	const world = await watcherWorld();
	await world.block(genuineReason);
	await world.post('answer', { answer: 'Keep investigating.', by: 'Chief of Staff' });
	expect(await world.retros()).toMatchObject([{ status: 'open' }]);
});

test('an operator hold on the parent survives retro handling', async () => {
	const world = await watcherWorld();
	await world.block(genuineReason);
	world.store.appendLocal({
		itemId: parentId,
		fields: { schedule_off: 1, schedule_hold_reason: 'Automatic launch paused by operator' }
	});
	expect(await world.show(parentId)).toMatchObject({
		status: 'blocked',
		schedule_off: true,
		schedule_hold: { reason: 'Automatic launch paused by operator' }
	});
	expect(await world.retros()).toMatchObject([{ status: 'open' }]);
});

test('dispatch defers a retro while the parent is operator-held, then launches it', async () => {
	const world = queueWorld();
	world.blockedParent({
		schedule_off: 1,
		schedule_hold_reason: 'Automatic launch paused by operator'
	});
	world.seedRetro();
	await world.tick();
	expect(world.start).not.toHaveBeenCalled();
	expect(world.retro()).toMatchObject({ status: 'open' });
	world.store.appendLocal({
		itemId: parentId,
		fields: { schedule_off: 0, schedule_hold_reason: null }
	});
	await world.tick();
	expect(world.start.mock.calls.map(([{ run }]) => run.item_id)).toEqual([retroId]);
});

test('dispatch discards a retro whose parent was unblocked before launch', async () => {
	const world = queueWorld();
	world.store.appendLocal({
		itemId: parentId,
		fields: {
			title: 'Parent task',
			kind: 'task',
			status: 'in_progress',
			blocked_reason: genuineReason
		}
	});
	world.seedRetro();
	await world.tick();
	expect(world.start).not.toHaveBeenCalled();
	expect(world.retro()).toMatchObject({ status: 'ignored', auto: null });
});

test('dispatch still launches a retro for a genuine unresolved stall', async () => {
	const world = queueWorld();
	world.blockedParent();
	world.seedRetro();
	await world.tick();
	expect(world.start.mock.calls.map(([{ run }]) => run.item_id)).toEqual([retroId]);
});

async function watcherWorld() {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	let clock = Date.parse('2026-12-19T17:29:00Z');
	const { store, items } = stallRetroRuntime(database, () => clock);
	store.appendLocal({
		itemId: parentId,
		fields: { title: 'Élan voice options', kind: 'task', status: 'open' }
	});
	const read = async (path: string, init?: RequestInit) =>
		(await items.handle(new Request(`http://tracker.fixture/items${path}`, init))).json();
	const post = (verb: string, body: object = {}, actor = 'session') =>
		read(`/${parentId}/${verb}`, {
			method: 'POST',
			headers: { 'x-tracker-as': actor },
			body: JSON.stringify(body)
		});
	return {
		store,
		show: (id: string) => read(`/${id}`),
		post: async (verb: string, body: object = {}, actor = 'session') => {
			clock += 1_000;
			return post(verb, body, actor);
		},
		block: async (reason: string) => {
			clock += 1_000;
			await post('block', { reason });
		},
		retros: () => read(`?status=all&parent=${parentId}`)
	};
}

function queueWorld() {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const clock = Date.parse('2026-12-19T17:29:00Z');
	const now = () => clock;
	const store = new TrackerPersistenceService(database, primary, { now });
	const items = new TrackerItemReadRepository(database, now);
	const repository = new TrackerDispatchRepository(store);
	const policy = fixturePolicy(now);
	const dispatcher = new TrackerDispatcherService(repository, policy);
	const start = vi.fn<TrackerDispatchRunner['start']>(async ({ run, key }) => ({
		type: 'session',
		session: { key, id: run.item_id, startedAt: clock, state: 'live' as const }
	}));
	const scheduler = new TrackerDispatchSchedulerService(repository, dispatcher, {
		policy,
		runner: { start, observe: async () => undefined },
		permitAutomatic: () => true,
		retroDispatchHold: stallRetroDispatchHold(store, items)
	});
	const summary = `Stall on ${primary} (blocked): ${genuineReason}`;
	return {
		store,
		start,
		tick: () => scheduler.tick(new AbortController().signal),
		blockedParent: (extra: Record<string, unknown> = {}) =>
			store.appendLocal({
				itemId: parentId,
				fields: {
					title: 'Parent task',
					kind: 'task',
					status: 'blocked',
					blocked_reason: genuineReason,
					...extra
				}
			}),
		seedRetro: () =>
			store.appendLocal({
				itemId: retroId,
				fields: {
					title: 'Retro: Parent task',
					parent: parentId,
					kind: 'task',
					status: 'open',
					auto: 'retro-token-1',
					computer: primary,
					launch_target: primary,
					launch_source: 'automatic',
					notes: `Stall on ${primary} (blocked): ${genuineReason}`,
					'note+': `${summary}\nStall cause ${cause}, report ${report}`
				}
			}),
		retro: () => items.getStored(retroId)
	};
}
