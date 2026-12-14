import { expect, test } from 'vitest';
import { backlogWorld } from '../../support/trackerCosBacklogFixture';
import type { BacklogWorld } from '../../support/trackerCosBacklogFixture.types';
import { hour, minute } from '../../support/trackerCosDeliveryFixture';

const kind = 'answer-delivery';
/** The text Tracker raises when a recorded answer reached no session. */
const notice = (run: number) =>
	`The recorded answer has no delivery receipt from run #${run} on fixture-hub. Tracker will retry when an eligible pane is available. Chief of Staff, check the session or its relaunch.`;

/** An item whose only run ended and left it blocked, as both reported items were. */
function blockedAfterRun(world: BacklogWorld, id: string, endedAt: number) {
	world.change(id, endedAt - 20 * minute, { title: `Item ${id}`, kind: 'task', status: 'open' });
	world.run(id, endedAt - 18 * minute, endedAt);
	world.change(id, endedAt, { status: 'blocked', blocked_reason: 'Waiting.' });
}

test('the 1 Dec replays: a notice about an answer from 29 Nov is never sent, and stays listed', () =>
	backlogWorld(async (world) => {
		// Both runs ended on 28 Nov. The notices were raised at 08:03 and 08:04 UTC the next day.
		blockedAfterRun(world, 'answered01', Date.UTC(2026, 10, 28, 23, 35));
		blockedAfterRun(world, 'answered02', Date.UTC(2026, 10, 28, 23, 59));
		const first = world.raise('answered01', notice(1387), Date.UTC(2026, 10, 29, 8, 3), kind);
		const second = world.raise('answered02', notice(949), Date.UTC(2026, 10, 29, 8, 4), kind);
		// Chief of Staff logged them as stale replays at 15:58 and 16:06 UTC on 1 Dec.
		const start = Date.UTC(2026, 11, 1, 15, 55);
		const pane = world.channel();
		for (let tick = 0; tick < 4; tick++) await pane.tick(start + tick * 5 * minute);
		expect(pane.sent.map(({ item_id }) => item_id)).toEqual([]);
		expect(pane.inbox()).toEqual(expect.arrayContaining([first.reason, second.reason]));
		// A restart builds a new round over the same store.
		const restarted = world.channel();
		await restarted.tick(start + hour);
		expect(restarted.sent).toEqual([]);
	}));

test('a notice is sent once while it is recent, also after a night with the pane closed', () =>
	backlogWorld(async (world) => {
		const evening = Date.UTC(2026, 10, 30, 21, 50);
		const morning = Date.UTC(2026, 11, 1, 8, 0);
		blockedAfterRun(world, 'answered03', evening - hour);
		blockedAfterRun(world, 'answered04', morning);
		world.raise('answered03', notice(1), evening, kind);
		const pane = world.channel();
		await pane.tick(morning);
		world.raise('answered04', notice(2), morning + 2 * minute, kind);
		for (let tick = 1; tick < 4; tick++) await pane.tick(morning + tick * 5 * minute);
		await pane.tick(morning + 13 * hour);
		expect(pane.sent.map(({ item_id }) => item_id)).toEqual(['answered03', 'answered04']);
	}));

test('a notice whose item moved on overnight is not sent in the morning', () =>
	backlogWorld(async (world) => {
		const night = Date.UTC(2026, 10, 30, 23, 0);
		const morning = Date.UTC(2026, 11, 1, 8, 0);
		blockedAfterRun(world, 'answered05', night - 2 * hour);
		blockedAfterRun(world, 'answered06', night - hour);
		blockedAfterRun(world, 'answered07', night - 30 * minute);
		for (const [index, id] of ['answered05', 'answered06', 'answered07'].entries())
			world.raise(id, notice(index + 5), night, kind);
		// One item was reopened at 07:00 and the other got a note at 07:30. The third did not change.
		world.change('answered05', morning - hour, { status: 'open' });
		world.change('answered06', morning - 30 * minute, {
			'note+': 'Relaunched by hand; the answer is in the brief.'
		});
		const pane = world.channel();
		for (let tick = 0; tick < 4; tick++) await pane.tick(morning + tick * 5 * minute);
		expect(pane.sent.map(({ item_id }) => item_id)).toEqual(['answered07']);
	}));
