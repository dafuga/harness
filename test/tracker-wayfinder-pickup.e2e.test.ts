import { expect, test } from 'vitest';
import { readWatchdogAlerts } from '../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { adapterIssue, adapterSourceId } from './support/trackerAdapterFixture';
import { wayfinderFixture, wayfinderMap, wayfinderTicket } from './support/trackerWayfinderFixture';

const blocked = { issue_dependencies_summary: { blocked_by: 1 } };

test('a close picks up the unblocked ticket and closes the finished item', async () => {
	const { database, feed, rows, poll } = wayfinderFixture();
	try {
		const first = wayfinderTicket(2, 'task');
		const next = wayfinderTicket(3, 'research', {
			...blocked,
			title: 'Investigate display scaling'
		});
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
			actions: [
				{ action: 'create', title: 'widgets#3: Investigate display scaling', auto_launch: true }
			],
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
		const hands = wayfinderTicket(7, 'task', {
			title: 'Enroll the service account',
			body: 'HITL: sign up for the service.'
		});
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

test('Charted by tracker links the map item and sets parent on created ticket items', async () => {
	const { database, feed, poll, store } = wayfinderFixture();
	try {
		store.appendLocal({
			itemId: 'w4kyx3kbs8',
			fields: { title: 'Chart widgets backlog', status: 'open' }
		});
		const map = wayfinderMap([wayfinderTicket(30, 'task')], '- Charted by tracker w4kyx3kbs8.');
		feed.maps = [map];
		await expect(poll()).resolves.toMatchObject({
			actions: [{ action: 'create', title: 'widgets#30: Ticket 30' }]
		});
		const charting = database
			.prepare('SELECT id, status, map FROM items WHERE id = ?')
			.get('w4kyx3kbs8') as { id: string; status: string; map: string | null };
		expect(charting).toEqual({ id: 'w4kyx3kbs8', status: 'open', map: map.html_url });
		const ticketRow = database
			.prepare('SELECT parent FROM items WHERE title = ?')
			.get('widgets#30: Ticket 30') as { parent?: string } | undefined;
		expect(ticketRow?.parent).toBe('w4kyx3kbs8');
	} finally {
		database.close();
	}
});

test('existing different map link is preserved with one note and unknown charting id records one alert', async () => {
	const { database, feed, poll, store } = wayfinderFixture();
	try {
		const existingUrl = 'https://github.com/example/widgets/issues/999';
		store.appendLocal({
			itemId: 'charted123',
			fields: { title: 'Existing map item', status: 'open', map: existingUrl }
		});
		const conflictMap = wayfinderMap(
			[wayfinderTicket(31, 'task')],
			'- Charted by tracker charted123.'
		);
		const unknownMap = wayfinderMap(
			[wayfinderTicket(32, 'task')],
			'- Charted by tracker missing999.'
		);
		unknownMap.html_url = 'https://github.com/example/widgets/issues/99';
		feed.maps = [conflictMap, unknownMap];
		await poll();
		await poll();
		const row = database.prepare('SELECT map FROM items WHERE id = ?').get('charted123') as {
			map: string | null;
		};
		expect(row.map).toBe(existingUrl);
		const notes = database
			.prepare('SELECT text FROM item_notes WHERE item_id = ?')
			.all('charted123') as { text: string }[];
		expect(notes.filter(({ text }) => text.includes('not overwritten'))).toHaveLength(1);
		const alerts = Object.values(readWatchdogAlerts(store)).filter(({ reason }) =>
			reason.includes('missing999')
		);
		expect(alerts).toHaveLength(1);
	} finally {
		database.close();
	}
});

test('a Wayfinder duplicate alerts without consuming a map slot', async () => {
	const { database, feed, rows, poll, store } = wayfinderFixture({ max_concurrent: 2 });
	try {
		const tickets = [6, 7].map((n) => wayfinderTicket(n, 'task'));
		tickets.push(wayfinderTicket(8, 'task', { title: 'Implement account enrollment' }));
		feed.maps = [wayfinderMap(tickets)];
		await expect(poll()).resolves.toMatchObject({
			actions: [
				{ action: 'create', title: 'widgets#6: Ticket 6' },
				{ action: 'duplicate', title: 'widgets#7: Ticket 7', auto_launch: false },
				{ action: 'create', auto_launch: true }
			]
		});
		expect(rows()).toHaveLength(2);
		expect(Object.keys(readWatchdogAlerts(store))).toHaveLength(1);
	} finally {
		database.close();
	}
});
