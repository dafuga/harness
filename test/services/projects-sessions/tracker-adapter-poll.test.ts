import { expect, test, vi } from 'vitest';
import {
	adapterFixture,
	adapterFollowUpFixture,
	adapterIssue,
	adapterSourceId,
	readFollowUpFixtureItems
} from '../../support/trackerAdapterFixture';

test('poll dry-run deduplicates explicit backfill without moving the source cursor', async () => {
	const { database, feed, readIssues, readTimeline, service, store } = adapterFixture({
		redactText: (text) => text.replace('fixture-private', '[redacted]')
	});
	try {
		const issue = adapterIssue({
			title: 'fixture-private',
			created_at: new Date(2_000).toISOString()
		});
		feed.issues = [issue, issue];
		const result = await service.poll(adapterSourceId, { dryRun: true, backfill: true });
		expect(result).toMatchObject({
			status: 'polled',
			dry_run: true,
			actions: [
				{
					action: 'create',
					external_id: '100',
					auto_launch: false,
					title: 'example/widgets #17: [redacted]'
				}
			]
		});
		expect(readIssues.mock.calls[0]?.[1]).toMatchObject({ since: 5_000, backfill: true });
		expect(readTimeline).not.toHaveBeenCalled();
		expect(store.maxSeq()).toBe(0);
		expect(database.prepare('SELECT cursor, last_run FROM adapter_sources').get()).toEqual({
			cursor: 10_000,
			last_run: null
		});
		expect(database.prepare('SELECT node FROM adapter_runner').get()).toBeUndefined();
	} finally {
		database.close();
	}
});

test('poll rejects a different durable owner before contacting the provider', async () => {
	const release = vi.fn();
	const { database, readIssues, service, store } = adapterFixture({
		lease: { owner: 'fixture-owner', tryAcquire: () => release }
	});
	try {
		database.exec("INSERT INTO adapter_runner(slot, node) VALUES (1, 'existing-owner')");
		await expect(service.poll(adapterSourceId)).resolves.toEqual({ status: 'not-owner' });
		expect(release).toHaveBeenCalledOnce();
		expect(readIssues).not.toHaveBeenCalled();
		expect(store.maxSeq()).toBe(0);
	} finally {
		database.close();
	}
});

test('poll distinguishes paused and removed sources from a successful intake', async () => {
	const { database, readIssues, service } = adapterFixture();
	try {
		database.exec('UPDATE adapter_sources SET paused = 1');
		await expect(service.poll(adapterSourceId)).resolves.toEqual({ status: 'inactive' });
		database.exec('UPDATE adapter_sources SET removed = 1');
		await expect(service.poll(adapterSourceId, { dryRun: true })).resolves.toEqual({
			status: 'inactive'
		});
		expect(readIssues).not.toHaveBeenCalled();
	} finally {
		database.close();
	}
});

test('poll uses the start watermark and receives each linked human comment once', async () => {
	const { database, feed, readIssues, service, store } = adapterFixture();
	try {
		readIssues.mockImplementationOnce(async function* () {
			feed.now = 50_000;
			yield adapterIssue();
		});
		const comment = {
			id: 101,
			issue_url: 'https://api.github.com/repos/example/widgets/issues/17',
			created_at: new Date(20_000).toISOString(),
			user: { type: 'User', login: 'fixture-human' }
		};
		feed.comments = [
			comment,
			comment,
			{ ...comment, id: 102, created_at: new Date(9_000).toISOString() },
			{ ...comment, id: 103, user: { type: 'Bot', login: 'fixture-bot' } },
			{ ...comment, id: 104, performed_via_github_app: {} },
			{ ...comment, id: 105, issue_url: 'https://api.github.com/repos/example/other/issues/17' }
		];
		await expect(service.poll(adapterSourceId)).resolves.toMatchObject({ events: 1 });
		expect(database.prepare('SELECT cursor, last_run FROM adapter_sources').get()).toEqual({
			cursor: 30_000,
			last_run: 50_000
		});
		expect(database.prepare('SELECT event_id FROM adapter_events').all()).toEqual([
			{ event_id: 'comment:101' }
		]);
		expect(store.opsSince(1, 10)).toMatchObject([
			{
				actor: adapterSourceId,
				fields: {
					adapter_notice: 'comment:101',
					'note+':
						'GitHub comment by @fixture-human: https://github.com/example/widgets/issues/17#issuecomment-101'
				}
			}
		]);
		await expect(service.poll(adapterSourceId)).resolves.toMatchObject({ events: 0 });
		expect(readIssues.mock.calls[1]?.[1].since).toBe(25_000);
		expect(store.maxSeq()).toBe(2);
	} finally {
		database.close();
	}
});

test('poll rejects a malformed stored source without exposing its configuration', async () => {
	const { database, readIssues, service } = adapterFixture();
	try {
		database.prepare('UPDATE adapter_sources SET config = ?').run('fixture-private invalid JSON');
		await expect(service.poll(adapterSourceId)).rejects.toThrow(/^Invalid Tracker adapter source$/);
		expect(readIssues).not.toHaveBeenCalled();
	} finally {
		database.close();
	}
});

test('poll accepts source-specific presentation and manual matching through an injected policy', async () => {
	const { database, feed, service, store } = adapterFixture({
		intakePolicy: () => ({
			titlePrefix: 'Fixture Widgets',
			matchesItem: (item) => item.agent === 'fixture',
			instructions: 'Read the fixture guide.'
		})
	});
	try {
		store.appendLocal({
			itemId: 'manual-item',
			fields: { title: 'Manual #17', agent: 'fixture', status: 'done' }
		});
		feed.issues.push(adapterIssue({ id: 200, number: 18 }));
		await expect(service.poll(adapterSourceId)).resolves.toMatchObject({
			actions: [
				{ action: 'link', item_id: 'manual-item', title: 'Fixture Widgets #17: Fixture issue' },
				{ action: 'create', title: 'Fixture Widgets #18: Fixture issue' }
			]
		});
		expect(store.opsSince(2, 10)).toMatchObject([
			{ fields: { adapter_instructions: 'Read the fixture guide.' } }
		]);
	} finally {
		database.close();
	}
});

test('poll previews and backfills actionable comments on open issues by exact ID', async () => {
	const fixture = adapterFollowUpFixture();
	const { database, feed, readIssue, readIssues, service, store, comment } = fixture;
	try {
		const before = store.maxSeq();
		const actions = [
			{ external_id: 'comment:101', action: 'create', auto_launch: true },
			{ external_id: 'comment:104', action: 'link', auto_launch: false, item_id: 'known-item' }
		];
		await expect(
			service.poll(adapterSourceId, { dryRun: true, backfillComments: true })
		).resolves.toMatchObject({ actions });
		expect(readIssues).not.toHaveBeenCalled();
		expect(readIssue.mock.calls.filter(([, id]) => id === '17')).toHaveLength(1);
		expect(store.maxSeq()).toBe(before);
		expect(database.prepare('SELECT * FROM adapter_links').all()).toEqual([]);
		await expect(service.poll(adapterSourceId, { backfillComments: true })).resolves.toMatchObject({
			actions
		});
		expect(database.prepare('SELECT cursor FROM adapter_sources').get()).toEqual({
			cursor: 10_000
		});
		const beforeHandoff = readFollowUpFixtureItems(database);
		expect(beforeHandoff).toEqual({
			original: {
				status: 'done',
				adapter_instructions: 'Tester-owned. Use Refs #17. Retest after verified live staging.'
			},
			covered: { status: 'in_progress' },
			correction: {
				notes: expect.stringContaining('/17#issuecomment-101'),
				due: new Date(feed.now).toISOString(),
				adapter_instructions:
					'Use the normal dev gate.\n\nTester-owned. Use Refs #17. Retest after verified live staging.'
			}
		});
		await expect(service.poll(adapterSourceId, { backfillComments: true })).resolves.toMatchObject({
			actions: []
		});
		feed.issues.splice(1);
		feed.comments = [
			{ ...comment, id: 110 },
			{ ...comment, id: 111, created_at: new Date(feed.now).toISOString() }
		];
		await expect(service.poll(adapterSourceId)).resolves.toMatchObject({
			actions: [{ external_id: 'comment:111', action: 'create' }]
		});
		await expect(service.poll(adapterSourceId)).resolves.toMatchObject({ actions: [] });
	} finally {
		database.close();
	}
});

test('poll maps structured cloud report comments from maintainer or Claude app to tracker note, alert, and done', async () => {
	const { database, feed, readIssues, service, store } = adapterFixture();
	try {
		readIssues.mockImplementationOnce(async function* () {
			yield adapterIssue({ id: 100, number: 17 });
			yield adapterIssue({ id: 200, number: 18, title: 'Second issue' });
		});
		feed.comments = [
			{
				id: 501,
				issue_url: 'https://api.github.com/repos/example/widgets/issues/17',
				created_at: new Date(20_000).toISOString(),
				user: { type: 'User', login: 'example' },
				body: 'Finished work.\nTRACKER_STATUS: alert\nTRACKER_ALERT: Cloud review flagged edge case\nTRACKER_SUMMARY: Opened PR #42 with unit tests.'
			},
			{
				id: 502,
				issue_url: 'https://api.github.com/repos/example/widgets/issues/18',
				created_at: new Date(21_000).toISOString(),
				user: { type: 'Bot', login: 'claude[bot]' },
				performed_via_github_app: {},
				body: 'All done.\nTRACKER_STATUS: done\nTRACKER_SUMMARY: Fixed widget parser and pushed PR #43.'
			}
		];
		await expect(service.poll(adapterSourceId)).resolves.toMatchObject({ events: 2 });
		const rows = database
			.prepare('SELECT id, status FROM items ORDER BY id')
			.all() as Array<{ id: string; status: string }>;
		expect(rows).toEqual([
			{ id: 'fixture-001', status: 'open' },
			{ id: 'fixture-002', status: 'done' }
		]);
		const notes = database
			.prepare('SELECT item_id, text FROM item_notes ORDER BY item_id, hlc')
			.all() as Array<{ item_id: string; text: string }>;
		expect(notes.some((n) => n.item_id === 'fixture-001' && n.text.includes('Opened PR #42'))).toBe(
			true
		);
		expect(notes.some((n) => n.item_id === 'fixture-002' && n.text.includes('Fixed widget parser'))).toBe(
			true
		);
		const alerts = JSON.parse(store.getMeta('watchdog_alerts') ?? '{}') as Record<
			string,
			{ reason: string }
		>;
		expect(
			Object.values(alerts).some((a) => a.reason.includes('Cloud review flagged edge case'))
		).toBe(true);
	} finally {
		database.close();
	}
});
