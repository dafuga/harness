import type { DatabaseSync } from 'node:sqlite';
import { adapterFixture, adapterIssue } from './trackerAdapterFixture';
import type { TrackerAdapterFeed } from './trackerAdapterFixture.types';

export function adapterFollowUpFixture() {
	const fixture = adapterFixture({
		intakePolicy: () => ({
			titlePrefix: 'Fixture Widgets',
			matchesItem: (item) => item.agent === 'fixture',
			instructions: 'Use the normal dev gate.',
			followUp: {
				author: 'fixture-tester',
				instructions: 'Tester-owned. Use Refs #{issue}. Retest after verified live staging.',
				coveredComments: { 104: 'known-item' }
			}
		})
	});
	const comment = seedFollowUpFeed(fixture.feed);
	seedFollowUpWork(fixture.store);
	return { ...fixture, comment };
}

function seedFollowUpFeed(feed: TrackerAdapterFeed) {
	const comment = {
		id: 101,
		body: 'Thank you so much for the update. The retry still fails.',
		issue_url: 'https://api.github.com/repos/example/widgets/issues/17',
		created_at: new Date(5_000).toISOString(),
		user: { type: 'User', login: 'Fixture-Tester' }
	};
	feed.issues = [
		adapterIssue({ created_at: comment.created_at, labels: [{ name: 'already labeled' }] }),
		adapterIssue({ id: 200, number: 18, state: 'closed' }),
		adapterIssue({ id: 300, number: 19, pull_request: {} })
	];
	feed.comments = [
		comment,
		comment,
		{ ...comment, id: 102, body: 'Thanks, it works now! 👍' },
		{ ...comment, id: 113, body: 'Thank you so much for the update.' },
		{ ...comment, id: 103, user: { type: 'User', login: 'example' } },
		{ ...comment, id: 104 },
		{ ...comment, id: 105, issue_url: comment.issue_url.replace('/17', '/18') },
		{ ...comment, id: 106, issue_url: comment.issue_url.replace('/17', '/19') },
		{ ...comment, id: 107, created_at: new Date(feed.now - 8 * 86400_000).toISOString() },
		{ ...comment, id: 108, performed_via_github_app: {} },
		{ ...comment, id: 109, user: { type: 'Bot', login: 'fixture-tester' } }
	];
	return comment;
}

function seedFollowUpWork(store: ReturnType<typeof adapterFixture>['store']) {
	for (const [itemId, description, status] of [
		['original', 'original work', 'done'],
		['known-item', 'known correction', 'in_progress']
	]) {
		store.appendLocal({
			itemId,
			fields: {
				title: `Fixture Widgets #17: ${description}`,
				kind: 'task',
				agent: 'fixture',
				status
			}
		});
	}
}

export function readFollowUpFixtureItems(database: DatabaseSync) {
	return {
		original: database
			.prepare("SELECT status, adapter_instructions FROM items WHERE id = 'original'")
			.get(),
		covered: database.prepare("SELECT status FROM items WHERE id = 'known-item'").get(),
		correction: database
			.prepare(
				"SELECT notes, due, adapter_instructions FROM items WHERE title LIKE '%GitHub comment 101%'"
			)
			.get()
	};
}
