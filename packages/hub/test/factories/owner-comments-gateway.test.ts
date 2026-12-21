import { expect, test } from 'vitest';
import { serveCommentsServer } from '../../src/routes/api/projects/[project]/comments/serveComments';
import { OWNER } from '../support/trackerOverviewFixture';
import {
	appsProjectKey,
	commentBody,
	postJson,
	sampleApp,
	setupOwnerScope
} from './owner-project-scope.fixture';

test('saves a plain comment without the Tracker gateway with a typed bundle receipt', async () => {
	const s = await setupOwnerScope();
	await s.bucket.put(await appsProjectKey(OWNER.id, 'proj-private'), JSON.stringify(sampleApp()));
	const deps = s.commentDeps();
	const created = await serveCommentsServer(
		postJson(
			'/api/projects/proj-private/comments',
			commentBody('c-plain-1', 'staging::1.0.0', 'rev-1', 'app.private.example'),
			s.ownerToken
		),
		'create',
		deps,
		{ project: 'proj-private' }
	);
	expect(created.status).toBe(202);
	expect(await created.json()).toMatchObject({
		comment: { id: 'c-plain-1', status: 'waiting' },
		bundle: {
			idempotencyKey: 'key-c-plain-1-0001',
			projectId: 'proj-private',
			revision: 'rev-1',
			commentIds: ['c-plain-1'],
			replayed: false,
			typedIntentOnly: true,
			liveCall: false,
			taskIntents: [
				{
					commentId: 'c-plain-1',
					projectId: 'proj-private',
					partId: 'part-nav',
					pageId: 'home',
					versionId: 'staging::1.0.0',
					revision: 'rev-1'
				}
			]
		}
	});
	const listed = await serveCommentsServer(
		s.getReq('/api/projects/proj-private/comments?host=app.private.example'),
		'list',
		deps,
		{ project: 'proj-private' }
	);
	expect(listed.status).toBe(200);
	expect(await listed.json()).toMatchObject({ comments: [{ id: 'c-plain-1' }] });
});

test('keeps a send-to-session comment as a saved draft when the Tracker gateway is missing', async () => {
	const s = await setupOwnerScope();
	await s.bucket.put(await appsProjectKey(OWNER.id, 'proj-private'), JSON.stringify(sampleApp()));
	const deps = s.commentDeps();
	const draft = await serveCommentsServer(
		postJson(
			'/api/projects/proj-private/comments',
			{
				...commentBody('c-send-1', 'staging::1.0.0', 'rev-1', 'app.private.example'),
				sendToSession: true
			},
			s.ownerToken
		),
		'create',
		deps,
		{ project: 'proj-private' }
	);
	expect(draft.status).toBe(503);
	expect(await draft.json()).toMatchObject({ error: 'TRACKER_UNAVAILABLE', receipt: null });
	const listed = await serveCommentsServer(
		s.getReq('/api/projects/proj-private/comments?host=app.private.example'),
		'list',
		deps,
		{ project: 'proj-private' }
	);
	expect(listed.status).toBe(200);
	expect(await listed.json()).toMatchObject({ comments: [{ id: 'c-send-1' }] });
});
