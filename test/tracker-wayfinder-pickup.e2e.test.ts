import { expect, test } from 'vitest';
import { readWatchdogAlerts } from '../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { adapterIssue, adapterSourceId } from './support/trackerAdapterFixture';
import { wayfinderFixture, wayfinderMap, wayfinderTicket } from './support/trackerWayfinderFixture';

const blocked = { issue_dependencies_summary: { blocked_by: 1 } };

test('a close picks up the unblocked ticket and closes the finished item', async () => {
	const { database, feed, rows, poll } = wayfinderFixture();
	try {
		const first = wayfinderTicket(2, 'task');
		const next = wayfinderTicket(3, 'research', blocked);
		const claimed = wayfinderTicket(4, 'task', { assignees: [{ login: 'someone' }] });
		const unknown = wayfinderTicket(5, 'task', { issue_dependencies_summary: undefined });
		feed.maps = [wayfinderMap([first, next, claimed, unknown], '- **Model:** sonnet')];
		await expect(poll()).resolves.toMatchObject({
			actions: [{ action: 'create', title: 'widgets#2: Ticket 2', auto_launch: true }]
		});
		expect(rows()).toMatchObject([
			{ status: 'open', model: 'sonnet', due: new Date(feed.now).toISOString() }
		]);
		expect(rows()[0]?.adapter_instructions).toContain(`Claim ${first.html_url} before any work`);
		await expect(poll()).resolves.toMatchObject({ actions: [], events: 0 });
		feed.now = 60_000;
		Object.assign(first, { state: 'closed', closed_at: new Date(50_000).toISOString() });
		next.issue_dependencies_summary = { blocked_by: 0 };
		await expect(poll()).resolves.toMatchObject({
			actions: [{ action: 'create', title: 'widgets#3: Ticket 3', auto_launch: true }],
			events: 1
		});
		expect(rows()).toMatchObject([{ status: 'done', due: null }, { status: 'open' }]);
		await expect(poll()).resolves.toMatchObject({ actions: [], events: 0 });
	} finally {
		database.close();
	}
});

test('human tickets go to Chief of Staff without a launch and manual items are linked', async () => {
	const { database, feed, rows, poll, store } = wayfinderFixture();
	try {
		store.appendLocal({
			itemId: 'manual',
			fields: { title: 'widgets#8: by hand', status: 'open' }
		});
		const talk = wayfinderTicket(6, 'grilling');
		const hands = wayfinderTicket(7, 'task', { body: 'HITL: sign up for the service.' });
		feed.maps = [wayfinderMap([talk, hands, wayfinderTicket(8, 'task')])];
		await expect(poll()).resolves.toMatchObject({
			actions: [
				{ action: 'create', chief: true, auto_launch: false },
				{ action: 'create', chief: true, auto_launch: false },
				{ action: 'link', item_id: 'manual' }
			]
		});
		expect(rows()).toHaveLength(3);
		expect(rows().filter(({ owner }) => owner === 'Chief of Staff')).toMatchObject([
			{ due: null, schedule_off: '1.0', schedule_hold_reason: expect.stringContaining('grilling') },
			{ due: null, schedule_off: '1.0', schedule_hold_reason: expect.stringContaining('HITL') }
		]);
		expect(Object.values(readWatchdogAlerts(store))).toHaveLength(2);
		feed.now = 60_000;
		Object.assign(talk, { state: 'closed', closed_at: new Date(50_000).toISOString() });
		await poll();
		expect(Object.values(readWatchdogAlerts(store))).toMatchObject([
			{ reason: expect.stringContaining('/issues/7') }
		]);
	} finally {
		database.close();
	}
});

test('a paused map holds its frontier until the Pause line is removed', async () => {
	const { database, feed, rows, poll } = wayfinderFixture();
	try {
		const tickets = [wayfinderTicket(2, 'task')];
		feed.maps = [wayfinderMap(tickets, '- **Pause:** wait for Chief of Staff.')];
		await expect(poll()).resolves.toMatchObject({
			actions: [{ action: 'held', reason: expect.stringContaining('Pause') }]
		});
		expect(rows()).toEqual([]);
		feed.maps = [wayfinderMap(tickets)];
		await expect(poll()).resolves.toMatchObject({ actions: [{ action: 'create' }] });
	} finally {
		database.close();
	}
});

test('the plain GitHub intake leaves ticket issues to an enrolled Wayfinder source', async () => {
	const { database, feed, service } = wayfinderFixture();
	try {
		feed.issues = [
			adapterIssue({ labels: [{ name: 'wayfinder:task' }] }),
			adapterIssue({ id: 101, number: 18 })
		];
		await expect(service.poll(adapterSourceId)).resolves.toMatchObject({
			actions: [{ action: 'create', title: 'example/widgets #18: Fixture issue' }]
		});
	} finally {
		database.close();
	}
});

test('non-BuildFlexity pickup holds app UI/screen tickets and harness-command markers', async () => {
	const { database, feed, rows, poll } = wayfinderFixture();
	try {
		const uiScreen = wayfinderTicket(20, 'task', { title: 'Build settings screen UI' });
		const marked = wayfinderTicket(21, 'task', {
			title: 'Add workspace header',
			body: 'Held: build via harness commands.'
		});
		const backend = wayfinderTicket(22, 'task', { title: 'Add webhook retry helper' });
		const hitl = wayfinderTicket(23, 'prototype', { title: 'Sketch dashboard flow' });
		feed.maps = [wayfinderMap([uiScreen, marked, backend, hitl])];
		await expect(poll()).resolves.toMatchObject({
			actions: [
				{ action: 'held', reason: expect.stringMatching(/harness|ui|screen/i) },
				{ action: 'held', reason: expect.stringMatching(/harness|held/i) },
				{ action: 'create', title: 'widgets#22: Add webhook retry helper', auto_launch: true },
				{ action: 'create', chief: true, auto_launch: false }
			]
		});
		expect(rows().map(({ title }) => title)).toEqual([
			'widgets#22: Add webhook retry helper',
			'widgets#23: Sketch dashboard flow'
		]);
	} finally {
		database.close();
	}
});
