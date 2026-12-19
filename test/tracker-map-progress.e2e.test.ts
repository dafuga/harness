import { expect, test } from 'vitest';
import { measureWorkload } from './support/measureWorkload';
import { fixtureMap, mapProgressFixture, mapTickets, otherMap } from './support/trackerMapFixture';

const firstCheck = '2026-12-05T12:00:00.000Z';
const counts = { done: 2, total: 6, working: 2, blocked: 1, checkedAt: firstCheck };

test('a poll stores done, total, working and blocked counts that GET /items returns', () =>
	measureWorkload('service.projects-sessions-tracker-map-progress', 'map-poll', async () => {
		const { add, call, tick, readMapTickets } = mapProgressFixture();
		const id = await add({ title: 'Wayfinder map: widgets', map: fixtureMap });
		await add({ title: 'widgets#905: Claimed by an open tracker item' });
		await add({ title: 'Unrelated', map: null });
		expect(await tick()).toEqual({ polled: 1, failed: 0 });
		expect(readMapTickets).toHaveBeenCalledTimes(1);
		const { body } = await call('GET', '/items?status=all');
		const item = body.find((row: { id: string }) => row.id === id);
		expect(item).toMatchObject({
			map: fixtureMap,
			mapProgress: { ...counts, error: null, failedAt: null }
		});
		expect(body.filter((row: { map: string | null }) => row.map)).toHaveLength(1);
	}));

test('one map read serves every item linked to it, and items wait two minutes between polls', async () => {
	const { add, tick, feed, readMapTickets } = mapProgressFixture();
	await add({ title: 'Map task', map: fixtureMap });
	await add({ title: 'Second item on the same map', map: fixtureMap });
	expect(await tick()).toEqual({ polled: 2, failed: 0 });
	expect(readMapTickets).toHaveBeenCalledTimes(1);
	feed.now += 60_000;
	expect(await tick()).toEqual({ polled: 0, failed: 0 });
	feed.now += 60_000;
	expect(await tick()).toEqual({ polled: 2, failed: 0 });
	expect(readMapTickets).toHaveBeenCalledTimes(2);
});

test('a failed read keeps the last counts and check time and records the error', async () => {
	const { add, call, tick, feed } = mapProgressFixture();
	const id = await add({ title: 'Map task', map: fixtureMap });
	await tick();
	feed.now += 120_000;
	feed.fail = true;
	expect(await tick()).toEqual({ polled: 0, failed: 1 });
	const { body } = await call('GET', `/items/${id}`);
	expect(body.mapProgress).toEqual({
		...counts,
		working: 1,
		error: 'GitHub map read failed (HTTP 502)',
		failedAt: '2026-12-05T12:02:00.000Z'
	});
	expect(JSON.stringify(body)).not.toContain('synthetic provider body');
	feed.now += 120_000;
	feed.fail = false;
	feed.tickets.set(
		900,
		mapTickets().map((ticket) => ({ ...ticket, state: 'closed' as const }))
	);
	await tick();
	expect((await call('GET', `/items/${id}`)).body.mapProgress).toEqual({
		done: 6,
		total: 6,
		working: 0,
		blocked: 0,
		checkedAt: '2026-12-05T12:04:00.000Z',
		error: null,
		failedAt: null
	});
});

test('a first failed read records the error without writing zero counts', async () => {
	const { add, call, tick, feed } = mapProgressFixture();
	feed.fail = true;
	const id = await add({ title: 'Map task', map: fixtureMap });
	await tick();
	expect((await call('GET', `/items/${id}`)).body.mapProgress).toEqual({
		done: null,
		total: null,
		working: null,
		blocked: null,
		checkedAt: null,
		error: 'GitHub map read failed (HTTP 502)',
		failedAt: firstCheck
	});
});

test('done items, nodes that do not own GitHub polling and manual adapters are not polled', async () => {
	const done = mapProgressFixture();
	const id = await done.add({ title: 'Finished map task', map: fixtureMap });
	await done.call('PATCH', `/items/${id}`, { status: 'done' });
	expect(await done.tick()).toEqual({ polled: 0, failed: 0 });
	for (const options of [{ owner: 'another-node' }, { manual: true }]) {
		const fixture = mapProgressFixture(options);
		await fixture.add({ title: 'Map task', map: fixtureMap });
		expect(await fixture.tick()).toEqual({ polled: 0, failed: 0 });
		expect(fixture.readMapTickets).not.toHaveBeenCalled();
	}
});

test('a replaced map reads as unread until its own counts arrive, and clearing it hides progress', async () => {
	const { add, call, tick, feed } = mapProgressFixture();
	const id = await add({ title: 'Map task', map: fixtureMap });
	await tick();
	await call('PATCH', `/items/${id}`, { map: otherMap });
	feed.fail = true;
	expect((await call('GET', `/items/${id}`)).body).toMatchObject({
		map: otherMap,
		mapProgress: null
	});
	await tick();
	expect((await call('GET', `/items/${id}`)).body.mapProgress).toMatchObject({
		done: null,
		error: 'GitHub map read failed (HTTP 502)'
	});
	await call('PATCH', `/items/${id}`, { map: 'none' });
	expect((await call('GET', `/items/${id}`)).body).toMatchObject({ map: null, mapProgress: null });
});
