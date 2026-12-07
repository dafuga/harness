import { expect, test } from 'vitest';
import { adapterFixture, adapterIssue, adapterSourceId } from '../../support/trackerAdapterFixture';

function assertCloudPollOutcome({ database, store }: ReturnType<typeof adapterFixture>) {
	const rows = database.prepare('SELECT id, status FROM items ORDER BY id').all() as Array<{
		id: string;
		status: string;
	}>;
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
	expect(
		notes.some((n) => n.item_id === 'fixture-002' && n.text.includes('Fixed widget parser'))
	).toBe(true);
	const alerts = JSON.parse(store.getMeta('watchdog_alerts') ?? '{}') as Record<
		string,
		{ reason: string }
	>;
	expect(
		Object.values(alerts).some((a) => a.reason.includes('Cloud review flagged edge case'))
	).toBe(true);
}

test('poll maps structured cloud report comments from maintainer or Claude app to tracker note, alert, and done', async () => {
	const fixture = adapterFixture();
	const { database, feed, readIssues, service } = fixture;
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
		assertCloudPollOutcome(fixture);
	} finally {
		database.close();
	}
});
