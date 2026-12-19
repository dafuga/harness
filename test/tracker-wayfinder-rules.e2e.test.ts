import { expect, test } from 'vitest';
import { TrackerItemReadRepository } from '../src/repositories/projects-sessions/TrackerItemReadRepository';
import { dueItemHold } from '../src/services/agents-providers/tracker-dispatcher-service/launchEligibility';
import { formatTrackerHostBrief } from '../src/services/projects-sessions/tracker-native-runtime-service/trackerHostBrief';
import { openPushAsks } from '../src/services/projects-sessions/tracker-web-push-service/openPushAsks';
import { wayfinderFixture, wayfinderMap, wayfinderTicket } from './support/trackerWayfinderFixture';

test('BuildFlexity pickup allows UI screen tickets unless explicitly held', async () => {
	const { database, feed, poll } = wayfinderFixture({
		target: 'dafuga/buildflexity',
		project: 'buildflexity'
	});
	try {
		const uiScreen = wayfinderTicket(30, 'task', {
			title: 'Build settings screen UI',
			html_url: 'https://github.com/dafuga/buildflexity/issues/30'
		});
		const marked = wayfinderTicket(31, 'task', {
			title: 'Build onboarding page',
			body: 'Build via harness commands.',
			html_url: 'https://github.com/dafuga/buildflexity/issues/31'
		});
		feed.maps = [
			{
				...wayfinderMap([uiScreen, marked]),
				html_url: 'https://github.com/dafuga/buildflexity/issues/1'
			}
		];
		await expect(poll()).resolves.toMatchObject({
			actions: [
				{ action: 'create', title: 'buildflexity#30: Build settings screen UI', auto_launch: true },
				{ action: 'held', reason: expect.stringMatching(/harness/i) }
			]
		});
	} finally {
		database.close();
	}
});

test('future start date skips pickup today and launches on that date', async () => {
	const { database, feed, rows, poll, store } = wayfinderFixture();
	try {
		feed.now = Date.parse('2026-12-06T12:00:00Z');
		store.appendLocal({
			itemId: 'future-item',
			fields: {
				title: 'widgets#40: Deferred task',
				kind: 'task',
				status: 'open',
				start: '2026-12-07'
			}
		});
		feed.maps = [wayfinderMap([wayfinderTicket(40, 'task', { title: 'Deferred task' })])];
		await expect(poll()).resolves.toMatchObject({
			actions: [
				{ action: 'held', item_id: 'future-item', reason: expect.stringContaining('start date') }
			]
		});
		expect(rows()[0]?.due).toBeNull();
		const policy = { node: 'dcnuc3', timezone: 'Europe/Lisbon' } as never;
		const dispatch = {
			id: 'future-item',
			title: 'widgets#40: Deferred task',
			kind: 'task',
			status: 'open' as const,
			start: '2026-12-07'
		};
		expect(dueItemHold(dispatch, policy, feed.now)).toBe('item start date is in the future');

		feed.now = Date.parse('2026-12-07T09:00:00Z');
		await expect(poll()).resolves.toMatchObject({
			actions: [{ action: 'link', item_id: 'future-item' }]
		});
		expect(rows()[0]?.due).toBe('2026-12-07T09:00:00.000Z');
		expect(dueItemHold(dispatch, policy, feed.now)).toBeNull();
	} finally {
		database.close();
	}
});

test('open wayfinder:grilling tickets appear as waiting on Daniel in needs-you list', async () => {
	const { database, feed, poll } = wayfinderFixture();
	try {
		const reader = new TrackerItemReadRepository(database);
		const grill = wayfinderTicket(50, 'grilling', { title: 'Grill billing model' });
		feed.maps = [wayfinderMap([grill])];
		await poll();
		const flagged = reader.list({ flagged: true, limit: 100 }, feed.now);
		const asks = openPushAsks(flagged);
		expect(asks).toHaveLength(1);
		expect(asks[0]?.question).toContain('Waiting on Daniel');
		expect(asks[0]?.question).toContain('widgets#50');
		expect(reader.digest(feed.now).daniel_decisions).toHaveLength(1);

		feed.now = 60_000;
		Object.assign(grill, { state: 'closed', closed_at: new Date(50_000).toISOString() });
		await poll();
		expect(openPushAsks(reader.list({ flagged: true, limit: 100 }, feed.now))).toEqual([]);
	} finally {
		database.close();
	}
});

test('per-map concurrency cap starts 4 of 22 frontier tickets and 1 more when one finishes', async () => {
	const { database, feed, rows, poll } = wayfinderFixture();
	try {
		const tickets = Array.from({ length: 22 }, (_, index) => wayfinderTicket(100 + index, 'task'));
		feed.maps = [wayfinderMap(tickets)];
		const first = await poll();
		if (first.status !== 'polled') throw new Error(`unexpected poll status: ${first.status}`);
		expect(first.actions.filter((action) => action.action === 'create')).toHaveLength(4);
		expect(first.actions.filter((action) => action.action === 'held')).toHaveLength(18);
		expect(rows()).toHaveLength(4);

		feed.now = 60_000;
		Object.assign(tickets[0], { state: 'closed', closed_at: new Date(50_000).toISOString() });
		const second = await poll();
		if (second.status !== 'polled') throw new Error(`unexpected poll status: ${second.status}`);
		expect(second.actions.filter((action) => action.action === 'create')).toHaveLength(1);
		expect(second.actions.filter((action) => action.action === 'held')).toHaveLength(17);
		expect(rows()).toHaveLength(5);
	} finally {
		database.close();
	}
});

test('chained tickets launch as one ordered session with Where to look and 100k handoff', async () => {
	const { database, feed, rows, poll } = wayfinderFixture();
	try {
		const reader = new TrackerItemReadRepository(database);
		const first = wayfinderTicket(60, 'task', {
			title: 'Step one',
			body: 'Chain: auth-flow\n\n## Where to look\n- `src/auth/one.ts`'
		});
		const second = wayfinderTicket(61, 'task', {
			title: 'Step two',
			body: 'Chain: auth-flow\n\n## Where to look\n- `src/auth/two.ts`',
			issue_dependencies_summary: { blocked_by: 1 }
		});
		const solo = wayfinderTicket(62, 'task', {
			title: 'Solo task',
			body: '## Where to look\n- `src/solo.ts`'
		});
		feed.maps = [wayfinderMap([first, second, solo])];
		const polled = await poll();
		if (polled.status !== 'polled') throw new Error(`unexpected poll status: ${polled.status}`);
		expect(polled.actions).toHaveLength(2);
		expect(rows()).toHaveLength(2);
		const chainRow = rows().find(({ title }) => String(title).includes('chain: auth-flow'));
		const soloRow = rows().find(({ title }) => String(title).includes('Solo task'));
		const chainBrief = formatTrackerHostBrief(reader.get(String(chainRow?.id)), 'Finish cleanly.');
		expect(chainBrief).toContain('Wayfinder chain: auth-flow');
		expect(chainBrief).toContain('#60: Step one');
		expect(chainBrief).toContain('#61: Step two');
		expect(chainBrief).toContain('src/auth/one.ts');
		expect(chainBrief).toContain('src/auth/two.ts');
		expect(chainBrief).toContain('~100k');
		const soloBrief = formatTrackerHostBrief(reader.get(String(soloRow?.id)), 'Finish cleanly.');
		expect(soloBrief).toContain('### Where to look');
		expect(soloBrief).toContain('src/solo.ts');

		feed.now = 60_000;
		Object.assign(first, { state: 'closed', closed_at: new Date(50_000).toISOString() });
		await poll();
		expect(rows().find(({ id }) => id === chainRow?.id)?.status).toBe('open');

		feed.now = 120_000;
		Object.assign(second, { state: 'closed', closed_at: new Date(110_000).toISOString() });
		await poll();
		expect(rows().find(({ id }) => id === chainRow?.id)?.status).toBe('done');
	} finally {
		database.close();
	}
});
