import { expect, test } from 'vitest';
import { readProjectAppComments } from '../../src/lib/projects-sessions/hub-home/appViewerAdapter';

const OWNER_ID = '117234567890123456789';
const STAGING_ITEM = {
	id: 'staging',
	name: 'Staging',
	version: 'v1.3.0',
	revision: 'rev-7',
	address: 'https://staging.example.test/app',
	health: 'healthy' as const,
	state: 'ready' as const,
	canBeOpened: 'yes' as const
};
const REPLY_ROW = {
	id: 'reply-1',
	commentId: 'req-owner-1',
	projectId: 'proj-alpha',
	versionId: 'staging::v1.3.0',
	authorId: OWNER_ID,
	body: 'Reply text',
	visible: true,
	createdAt: '2026-12-20T16:00:00.000Z'
};
const PAYLOAD = {
	comments: [
		{
			id: 'req-owner-1',
			projectId: 'proj-alpha',
			partId: 'part-hero',
			pageId: 'page-home',
			versionId: 'staging::v1.3.0',
			authorId: OWNER_ID,
			body: 'Test',
			revision: 'rev-7',
			status: 'waiting',
			visible: true,
			createdAt: '2026-12-20T15:00:00.000Z',
			replies: [REPLY_ROW]
		}
	],
	replies: [REPLY_ROW]
};
const fetcher = async () => Response.json(PAYLOAD);

test('app comments show the owner label, never the raw account id', async () => {
	const res = await readProjectAppComments({
		projectId: 'proj-alpha',
		environment: STAGING_ITEM,
		allowedHosts: ['staging.example.test'],
		fetcher
	});
	expect(res.ok).toBe(true);
	if (!res.ok) return;
	expect(res.comments.messages.map((m) => m.authorName)).toEqual(['You', 'You']);
	expect(JSON.stringify(res.comments.messages)).not.toContain(OWNER_ID);

	const named = await readProjectAppComments({
		projectId: 'proj-alpha',
		environment: STAGING_ITEM,
		allowedHosts: ['staging.example.test'],
		viewerName: 'Daniel Fugere',
		fetcher
	});
	expect(named.ok).toBe(true);
	if (!named.ok) return;
	expect(named.comments.messages.map((m) => m.authorName)).toEqual([
		'Daniel Fugere',
		'Daniel Fugere'
	]);
});
