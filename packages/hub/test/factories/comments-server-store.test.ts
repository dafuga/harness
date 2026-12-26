import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { readLiveProjectParts } from '../../src/lib/explorer/readLiveProjectParts';
import type { CommentProjectRecord } from '../../src/lib/factories/CommentsServerFactory.types';
import {
	dispatchHubApiFactory,
	HUB_API_FACTORY_BINDINGS
} from '../../src/lib/factories/hubApiFactoryDispatch';
import type { SessionRecord } from '../../src/models/accounts-access/HubAuthStore.types';
import { serveCommentsServer } from '../../src/routes/api/projects/[project]/comments/serveComments';
import type { CommentsBucket } from '../../src/routes/api/projects/[project]/comments/serveComments.types';
import {
	commentsObjectKey,
	CommentsStoreConflictError,
	createOwnerCommentsStore,
	seedOwnerCommentsProject
} from '../../src/routes/api/projects/[project]/comments/serveCommentsStore';

const ORIGIN = 'https://hub.example';
const REPO_ROOT = resolve(import.meta.dirname, '../../../..');
const ownerProject: CommentProjectRecord = {
	id: 'proj-harbor',
	ownerId: 'owner-1',
	memberIds: ['member-1'],
	allowedHosts: ['hub.harbor.example'],
	revision: 'rev-1',
	agents: [{ id: 'agent-1', projectId: 'proj-harbor', available: true }]
};

function makeBucket(): CommentsBucket {
	const data = new Map<string, { text: string; etag: string }>();
	let seq = 0;
	return {
		async get(key) {
			const row = data.get(key);
			return row ? { etag: row.etag, text: async () => row.text } : null;
		},
		async put(key, value, options) {
			const existing = data.get(key);
			if (options?.onlyIf?.etagDoesNotMatch === '*' && existing) return null;
			if (options?.onlyIf?.etagMatches && existing?.etag !== options.onlyIf.etagMatches) {
				return null;
			}
			const etag = `etag-${++seq}`;
			data.set(key, { text: value, etag });
			return { key, etag };
		}
	};
}

const ownerSession = (id: string) =>
	({
		id: 'sess-1',
		actor: { id, email: `${id}@example.com`, name: id },
		kind: 'browser',
		resource: 'projects',
		createdAt: Date.now() - 1000,
		expiresAt: Date.now() + 60_000,
		revokedAt: null
	}) as unknown as SessionRecord;

test('digests owner and project IDs into private keys and seeds without overwrite', async () => {
	const keyA = await commentsObjectKey('owner-1', 'proj-harbor');
	const keyB = await commentsObjectKey('owner-2', 'proj-harbor');
	expect(keyA).toMatch(/^comments\/v1\/[0-9a-f]{64}\/[0-9a-f]{64}\.json$/);
	expect(keyA).not.toContain('owner-1');
	expect(keyA).not.toContain('proj-harbor');
	expect(keyA).not.toBe(keyB);
	await expect(commentsObjectKey('', 'proj-harbor')).rejects.toThrow();

	const bucket = makeBucket();
	expect(await seedOwnerCommentsProject(bucket, 'owner-2', ownerProject)).toBe(false);
	expect(await seedOwnerCommentsProject(bucket, 'owner-1', ownerProject)).toBe(true);
	expect(await seedOwnerCommentsProject(bucket, 'owner-1', ownerProject)).toBe(false);
});

test('persists comments and typed-only intents across fresh owner store instances', async () => {
	const bucket = makeBucket();
	await seedOwnerCommentsProject(bucket, 'owner-1', ownerProject);
	const body = {
		commentId: 'c-1',
		partId: 'part-hero',
		pageId: 'page-home',
		versionId: 'v1',
		body: 'Fix hero wrap',
		expectedRevision: 'rev-1',
		host: 'hub.harbor.example',
		idempotencyKey: 'persist-key-1'
	};
	let writes = 0;
	const counted: CommentsBucket = {
		get: bucket.get,
		put: (...args) => {
			writes++;
			return bucket.put(...args);
		}
	};
	const create = (payload = body) =>
		serveCommentsServer(
			new Request(`${ORIGIN}/api/projects/proj-harbor/comments`, {
				method: 'POST',
				headers: { origin: ORIGIN, 'content-type': 'application/json' },
				body: JSON.stringify(payload)
			}),
			'create',
			{
				ownerId: 'owner-1',
				sessions: { resolve: async () => ownerSession('owner-1') },
				store: createOwnerCommentsStore(counted, 'owner-1')
			},
			{ project: 'proj-harbor' }
		);
	const first = await create();
	expect(first.status).toBe(202);
	const original = (await first.json()) as { comment: object };
	const replay = await create();
	expect(replay.status).toBe(200);
	expect(await replay.json()).toMatchObject({
		comment: original.comment,
		bundle: { replayed: true }
	});
	expect((await create({ ...body, body: 'Changed' })).status).toBe(409);
	expect((await create({ ...body, idempotencyKey: 'persist-key-2' })).status).toBe(409);
	expect(writes).toBe(1);

	const otherOwner = await serveCommentsServer(
		new Request(`${ORIGIN}/api/projects/proj-harbor/comments?host=hub.harbor.example`),
		'list',
		{
			ownerId: 'owner-1',
			sessions: { resolve: async () => ownerSession('owner-2') },
			store: createOwnerCommentsStore(bucket, 'owner-1')
		},
		{ project: 'proj-harbor' }
	);
	expect(otherOwner.status).toBe(404);
	expect(otherOwner.headers.get('cache-control')).toContain('no-store');

	const listed = await serveCommentsServer(
		new Request(`${ORIGIN}/api/projects/proj-harbor/comments?host=hub.harbor.example`),
		'list',
		{
			ownerId: 'owner-1',
			sessions: { resolve: async () => ownerSession('owner-1') },
			store: createOwnerCommentsStore(bucket, 'owner-1')
		},
		{ project: 'proj-harbor' }
	);
	expect(listed.status).toBe(200);
	expect(await listed.json()).toMatchObject({ comments: [{ id: 'c-1', status: 'waiting' }] });
});

test('fails closed on etag conflict and missing owner config', async () => {
	const base = makeBucket();
	await seedOwnerCommentsProject(base, 'owner-1', ownerProject);
	const racy: CommentsBucket = {
		get: (key) => base.get(key),
		put: async () => null
	};
	const store = createOwnerCommentsStore(racy, 'owner-1');
	await expect(
		store.saveComment?.({
			id: 'c-race',
			projectId: 'proj-harbor',
			partId: 'part-1',
			pageId: 'page-1',
			versionId: 'v1',
			authorId: 'owner-1',
			body: 'Race',
			revision: 'rev-1',
			status: 'waiting',
			visible: true,
			createdAt: '2026-12-20T12:00:00.000Z'
		})
	).rejects.toBeInstanceOf(CommentsStoreConflictError);

	const noOwner = await dispatchHubApiFactory(
		'CommentsServerFactory',
		{ request: new Request(`${ORIGIN}/api/projects/proj-harbor/comments`) },
		'comments-list'
	);
	expect(noOwner.status).toBe(404);
	expect(noOwner.headers.get('cache-control')).toContain('no-store');
});

test('registers CommentsFactory and CommentsServerFactory in Explore and Hub bindings', () => {
	const snapshot = readLiveProjectParts(REPO_ROOT);
	const client = snapshot.factories.find((f) => f.name === 'CommentsFactory');
	const server = snapshot.factories.find((f) => f.name === 'CommentsServerFactory');
	expect(client).toMatchObject({ status: 'Complete', stepCount: 3 });
	expect(server).toMatchObject({ status: 'Complete', stepCount: 4 });
	expect(server?.usedBy).toEqual(
		expect.arrayContaining([
			'/api/projects/[project]/comments',
			'/api/projects/[project]/comments/[comment]/reply',
			'/api/projects/[project]/comments/[comment]/resolve'
		])
	);
	const boundRoutes = HUB_API_FACTORY_BINDINGS.filter(
		(b) => b.factory === 'CommentsServerFactory'
	).flatMap((b) => b.routes);
	expect(boundRoutes).toEqual(
		expect.arrayContaining([
			'/api/projects/[project]/comments',
			'/api/projects/[project]/comments/[comment]/reply',
			'/api/projects/[project]/comments/[comment]/resolve'
		])
	);
});
