import { expect, test } from 'vitest';
import type * as Comments from '../../src/lib/factories/CommentsServerFactory.types';
import type { SessionRecord } from '../../src/models/accounts-access/HubAuthStore.types';
import {
	handleCommentsOperation,
	serveCommentsServer
} from '../../src/routes/api/projects/[project]/comments/serveComments';
import type { CommentsRouteStore } from '../../src/routes/api/projects/[project]/comments/serveComments.types';
const ORIGIN = 'https://hub.example';
const baseProject: Comments.CommentProjectRecord = {
	id: 'proj-harbor',
	ownerId: 'owner-1',
	memberIds: ['member-1'],
	allowedHosts: ['hub.harbor.example'],
	revision: 'rev-10',
	agents: [{ id: 'agent-harbor-1', projectId: 'proj-harbor', available: true }]
};
const makeSession = (
	actorId: string,
	kind: 'browser' | 'native' = 'browser',
	resource: 'projects' | 'other' = 'projects',
	actorKind: 'person' | 'agent' = 'person'
) =>
	({
		id: 'sess-1',
		actor: { id: actorId, email: `${actorId}@example.com`, name: actorId, kind: actorKind },
		kind,
		resource,
		createdAt: Date.now() - 1000,
		expiresAt: Date.now() + 60_000,
		revokedAt: null
	}) as unknown as SessionRecord;
function makeStore(
	project: Comments.CommentProjectRecord | null = baseProject
): CommentsRouteStore {
	const comments = new Map<string, Comments.StoredCommentRecord>();
	const bundles = new Map<string, Comments.CommentTaskBundle>();
	return {
		getProject: async (id) => (project && project.id === id ? project : null),
		listComments: async (projectId) =>
			[...comments.values()].filter((e) => e.projectId === projectId),
		getBundle: async (key) => bundles.get(key) ?? null,
		saveBundle: async (bundle) => void bundles.set(bundle.idempotencyKey, bundle),
		saveComment: async (comment) => void comments.set(comment.id, comment)
	};
}
const sessionsFor = (session: SessionRecord | null) => ({ resolve: async () => session });
const post = (path: string, body: unknown, origin = ORIGIN) =>
	new Request(`${ORIGIN}${path}`, {
		method: 'POST',
		headers: { origin, 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
const createPayload = (commentId: string, idempotencyKey?: string) => ({
	commentId,
	partId: 'part-hero',
	pageId: 'page-home',
	versionId: 'v18',
	body: 'Tighten hero padding',
	expectedRevision: 'rev-10',
	host: 'hub.harbor.example',
	...(idempotencyKey ? { idempotencyKey } : {})
});
test('masks unauthenticated, wrong-resource and non-member callers as 404 private no-store', async () => {
	const store = makeStore();
	const cases = [
		sessionsFor(null),
		sessionsFor(makeSession('owner-1', 'native', 'other')),
		sessionsFor(makeSession('outsider'))
	];
	for (const sessions of cases) {
		const res = await serveCommentsServer(
			new Request(`${ORIGIN}/api/projects/proj-harbor/comments?host=hub.harbor.example`),
			'list',
			{ ownerId: 'owner-1', sessions, store },
			{ project: 'proj-harbor' }
		);
		expect(res.status).toBe(404);
		expect(res.headers.get('cache-control')).toContain('no-store');
	}
	const badOp = await handleCommentsOperation(
		{ request: new Request(`${ORIGIN}/api/projects/proj-harbor/comments`) },
		'unknown-op'
	);
	expect(badOp.status).toBe(404);
});
test('enforces same-origin, HTTP method, body validation and unavailable store', async () => {
	const deps = {
		ownerId: 'owner-1',
		sessions: sessionsFor(makeSession('owner-1')),
		store: makeStore()
	};
	const url = `${ORIGIN}/api/projects/proj-harbor/comments`;
	const params = { project: 'proj-harbor' };
	const cases = [
		[new Request(url, { method: 'DELETE' }), 'list', deps, 405],
		[post('/api/projects/proj-harbor/comments', {}, 'https://evil.example'), 'create', deps, 403],
		[post('/api/projects/proj-harbor/comments', { extra: true }), 'create', deps, 400],
		[new Request(url), 'list', { ownerId: deps.ownerId, sessions: deps.sessions, store: null }, 503]
	] as const;
	for (const [req, action, d, expected] of cases) {
		expect((await serveCommentsServer(req, action, d, params)).status).toBe(expected);
	}
});
test('creates idempotent comments and lists scoped items for members', async () => {
	const store = makeStore();
	const ownerDeps = { ownerId: 'owner-1', sessions: sessionsFor(makeSession('owner-1')), store };
	const body = createPayload('c-100', 'http-cmt-001');
	const created = await serveCommentsServer(
		post('/api/projects/proj-harbor/comments', body),
		'create',
		ownerDeps,
		{ project: 'proj-harbor' }
	);
	expect(created.status).toBe(202);
	expect(await created.json()).toMatchObject({
		comment: { id: 'c-100', status: 'waiting' },
		bundle: { replayed: false, agentId: 'agent-harbor-1', typedIntentOnly: true, liveCall: false }
	});
	const replay = await serveCommentsServer(
		post('/api/projects/proj-harbor/comments', body),
		'create',
		ownerDeps,
		{ project: 'proj-harbor' }
	);
	expect(replay.status).toBe(200);
	expect(await replay.json()).toMatchObject({ bundle: { replayed: true } });
	const listed = await serveCommentsServer(
		new Request(
			`${ORIGIN}/api/projects/proj-harbor/comments?part=part-hero&host=hub.harbor.example`
		),
		'list',
		{ ownerId: 'member-1', sessions: sessionsFor(makeSession('member-1')), store },
		{ project: 'proj-harbor' }
	);
	expect(listed.status).toBe(200);
	expect(await listed.json()).toMatchObject({ comments: [{ id: 'c-100' }], replies: [] });
});
test('keeps comment waiting when no agent is free', async () => {
	const busyStore = makeStore({
		...baseProject,
		agents: [{ id: 'agent-harbor-1', projectId: 'proj-harbor', available: false }]
	});
	const waiting = await serveCommentsServer(
		post('/api/projects/proj-harbor/comments', createPayload('c-101', 'http-cmt-002')),
		'create',
		{ ownerId: 'owner-1', sessions: sessionsFor(makeSession('owner-1')), store: busyStore },
		{ project: 'proj-harbor' }
	);
	expect(waiting.status).toBe(503);
	expect(await waiting.json()).toMatchObject({ error: 'NO_AGENT_FREE', status: 'waiting' });
	expect((await busyStore.listComments('proj-harbor')).map((c) => [c.id, c.status])).toEqual([
		['c-101', 'waiting']
	]);
});
test('deduplicates replies, refuses agent resolution, and allows person resolution', async () => {
	const store = makeStore();
	const ownerDeps = { ownerId: 'owner-1', sessions: sessionsFor(makeSession('owner-1')), store };
	const agentDeps = {
		ownerId: 'member-1',
		sessions: sessionsFor(makeSession('member-1', 'browser', 'projects', 'agent')),
		store
	};
	await serveCommentsServer(
		post('/api/projects/proj-harbor/comments', createPayload('c-200')),
		'create',
		ownerDeps,
		{ project: 'proj-harbor' }
	);
	const replyBody = {
		body: 'Adjusted contrast.',
		expectedRevision: 'rev-10',
		host: 'hub.harbor.example',
		idempotencyKey: 'reply-key-01'
	};
	const params = { project: 'proj-harbor', comment: 'c-200' };
	const agentReply = await serveCommentsServer(
		post('/api/projects/proj-harbor/comments/c-200/reply', replyBody),
		'reply',
		agentDeps,
		params
	);
	expect(await agentReply.json()).toMatchObject({
		status: { status: 'answered' },
		replayed: false
	});
	const replay = await serveCommentsServer(
		post('/api/projects/proj-harbor/comments/c-200/reply', replyBody),
		'reply',
		agentDeps,
		params
	);
	expect(await replay.json()).toMatchObject({ replayed: true });
	expect((await store.listComments('proj-harbor'))[0].replies).toHaveLength(1);
	const resolveBody = { expectedRevision: 'rev-10', host: 'hub.harbor.example' };
	const agentResolve = await serveCommentsServer(
		post('/api/projects/proj-harbor/comments/c-200/resolve', resolveBody),
		'resolve',
		agentDeps,
		params
	);
	expect(agentResolve.status).toBe(403);
	expect(await agentResolve.json()).toMatchObject({ error: 'AGENT_RESOLVE_FORBIDDEN' });
	const personResolve = await serveCommentsServer(
		post('/api/projects/proj-harbor/comments/c-200/resolve', resolveBody),
		'resolve',
		ownerDeps,
		params
	);
	expect(await personResolve.json()).toMatchObject({ status: { status: 'resolved' } });
});
test('originless project comments require a native bearer session without cookies', async () => {
	const send = (kind: 'browser' | 'native', headers: Record<string, string>) => {
		const req = post('/api/projects/proj-harbor/comments', createPayload('c-102', 'http-cmt-002'));
		req.headers.delete('origin');
		for (const [k, v] of Object.entries(headers)) req.headers.set(k, v);
		const deps = {
			ownerId: 'owner-1',
			sessions: sessionsFor(makeSession('owner-1', kind)),
			store: makeStore()
		};
		return serveCommentsServer(req, 'create', deps, { project: 'proj-harbor' });
	};
	const auth = { authorization: 'Bearer fixture' };
	expect((await send('browser', auth)).status).toBe(403);
	expect((await send('native', {})).status).toBe(403);
	expect((await send('native', { ...auth, cookie: 'other=1' })).status).toBe(403);
	expect((await send('native', auth)).ok).toBe(true);
});
