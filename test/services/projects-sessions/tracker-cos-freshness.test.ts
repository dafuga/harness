import { expect, test } from 'vitest';
import {
	backlogWorld,
	deliveredFrom,
	raisedFrom,
	recordReplayedQueue
} from '../../support/trackerCosBacklogFixture';
import type { BacklogWorld } from '../../support/trackerCosBacklogFixture.types';
import { hour, minute } from '../../support/trackerCosDeliveryFixture';

const live = 'liveitem01';
const other = 'liveitem02';

/** An item whose session is running now and has not changed status since it started. */
function running(world: BacklogWorld, id: string, startedAt: number) {
	world.change(id, startedAt, { title: `Live ${id}`, kind: 'task', status: 'in_progress' });
	world.run(id, startedAt, null);
}

test('the 1 Dec queue: messages from 29 Nov runs that ended are never sent, a live ask is', () =>
	backlogWorld(async (world) => {
		const recorded = recordReplayedQueue(world);
		// The last recorded status change was at 10:03 UTC, during the morning's deliveries.
		const start = deliveredFrom + 30 * minute;
		running(world, live, start - 10 * minute);
		const ask = world.raise(live, 'Which landing route should this use?', start - minute);
		const pane = world.channel();
		// One message every five minutes, as the pane took them until 11:45 UTC.
		for (let tick = 0; tick < 18; tick++) await pane.tick(start + tick * 5 * minute);
		expect(pane.sent.map(({ reason }) => reason)).toEqual([ask.reason]);
		expect(pane.inbox(), 'retired messages stay readable in the inbox').toEqual(
			expect.arrayContaining(recorded)
		);
		// A restart builds a new round over the same store.
		const restarted = world.channel();
		await restarted.tick(start + 3 * hour);
		expect(restarted.sent).toEqual([]);
	}));

test('five hours after they were raised, only the message whose item had not changed is due', () =>
	backlogWorld(async (world) => {
		const asOf = raisedFrom + 5 * hour;
		const recorded = recordReplayedQueue(world, asOf);
		const pane = world.channel();
		for (let tick = 0; tick < 14; tick++) await pane.tick(asOf + tick * 5 * minute);
		// Recorded item 4 had no run and kept its status until 1 Dec.
		expect(pane.sent.map(({ reason }) => reason)).toEqual([recorded[6]]);
	}));

test('one item sends its newest waiting message, counted with the earlier ones', () =>
	backlogWorld(async (world) => {
		const start = deliveredFrom;
		running(world, live, start - hour);
		for (const [index, text] of [
			'First plan.',
			'Second plan.',
			'Ignore both, third plan.'
		].entries())
			world.raise(live, text, start + index * minute);
		const pane = world.channel();
		for (let tick = 0; tick < 4; tick++) await pane.tick(start + (10 + 5 * tick) * minute);
		expect(pane.sent.map(({ reason, earlier }) => [reason, earlier])).toEqual([
			['Ignore both, third plan.', 2]
		]);
		expect(pane.inbox()).toHaveLength(3);
		world.raise(live, 'Fourth plan.', start + 40 * minute);
		await pane.tick(start + 45 * minute);
		expect(pane.sent.map(({ reason, earlier }) => [reason, earlier])[1]).toEqual([
			'Fourth plan.',
			undefined
		]);
	}));

test('an item that keeps writing keeps its place in the queue', () =>
	backlogWorld(async (world) => {
		const start = deliveredFrom;
		running(world, live, start - hour);
		running(world, other, start - hour);
		world.raise(live, 'Live item, first.', start);
		world.raise(other, 'Other item.', start + minute);
		world.raise(live, 'Live item, second.', start + 2 * minute);
		const pane = world.channel();
		await pane.tick(start + 5 * minute);
		await pane.tick(start + 10 * minute);
		expect(pane.sent.map(({ reason }) => reason)).toEqual(['Live item, second.', 'Other item.']);
	}));

test('a later update does not replace an open decision, and an outage is never retired', () =>
	backlogWorld(async (world) => {
		const start = deliveredFrom;
		world.change(other, start - 3 * hour, {
			title: 'Monitor',
			kind: 'task',
			status: 'in_progress'
		});
		world.run(other, start - 3 * hour, start - 2 * hour + minute);
		running(world, live, start - hour);
		world.raise(live, 'Please decide: land today or wait for the release?', start);
		world.raise(live, 'FYI the focused tests pass.', start + minute);
		world.raise(other, 'Production is down for the staging API.', start - 2 * hour);
		world.raise(other, 'FYI the monitor restarted.', start - 2 * hour + 30_000);
		const pane = world.channel();
		for (let tick = 1; tick < 5; tick++) await pane.tick(start + tick * 5 * minute);
		expect(pane.sent.map(({ reason }) => reason).sort()).toEqual([
			'FYI the focused tests pass.',
			'Please decide: land today or wait for the release?',
			'Production is down for the staging API.'
		]);
	}));

test('a message waits while nothing changed on its item, for at most twelve hours', () =>
	backlogWorld(async (world) => {
		const start = raisedFrom;
		world.change(other, start - 16 * hour, { title: 'Old', kind: 'task', status: 'open' });
		world.change(live, start - hour, { title: 'No runs', kind: 'task', status: 'open' });
		world.raise(live, 'A monitor saw the nightly report fail.', start);
		world.raise(other, 'A monitor saw this thirteen hours ago.', start - 3 * hour);
		const pane = world.channel();
		// Overnight the pane takes nothing, so the first tick is ten hours after the first message.
		await pane.tick(start + 10 * hour);
		await pane.tick(start + 10 * hour + 5 * minute);
		expect(pane.sent.map(({ reason }) => reason)).toEqual([
			'A monitor saw the nightly report fail.'
		]);
	}));

test('a waiting message is retired when its item starts another run or changes status', () =>
	backlogWorld(async (world) => {
		const start = deliveredFrom;
		world.change(live, start - hour, { title: 'Handoff', kind: 'task', status: 'in_progress' });
		world.run(live, start - hour, start + 2 * minute);
		world.raise(live, 'Question from the first run.', start);
		world.run(live, start + 3 * minute, null);
		running(world, other, start - hour);
		world.raise(other, 'Question before the block.', start);
		world.change(other, start + minute, { status: 'blocked', blocked_reason: 'Waiting.' });
		const pane = world.channel();
		await pane.tick(start + 5 * minute);
		expect(pane.sent).toEqual([]);
	}));
