import { expect, test, vi } from 'vitest';
import {
	applyStatusIntent,
	checkScopedAccess,
	deriveCommentIntentKey,
	makeTaskIntent,
	projectComments
} from '../../../hub/src/lib/factories/CommentsServerFactory';
import type {
	CommentProjectRecord,
	CommentTaskBundle,
	StoredCommentRecord
} from '../../../hub/src/lib/factories/CommentsServerFactory.types';
import type { AppEnvironmentItem } from '../../src/components/projects-sessions/hub-home/BrowserBar.types';
import {
	appCommentVersionId,
	readProjectAppComments,
	submitProjectAppComment
} from '../../src/lib/projects-sessions/hub-home/appViewerAdapter';

const ALLOWED = ['staging.example.test', 'prod.example.test'];
const PROJECT: CommentProjectRecord = {
	id: 'proj-alpha',
	ownerId: 'owner-1',
	memberIds: ['member-1'],
	allowedHosts: ALLOWED,
	revision: 'rev-7',
	agents: [{ id: 'agent-1', projectId: 'proj-alpha', available: true }]
};
const BASE = {
	version: 'v1.3.0',
	revision: 'rev-7',
	health: 'healthy' as const,
	state: 'ready' as const,
	canBeOpened: 'yes' as const
};
const STAGING: AppEnvironmentItem = {
	id: 'staging',
	name: 'Staging',
	address: 'https://staging.example.test/app',
	...BASE
};
const PROD: AppEnvironmentItem = {
	id: 'production',
	name: 'Production',
	address: 'https://prod.example.test/app',
	...BASE
};
const SUB = {
	projectId: 'proj-alpha',
	environmentId: 'staging',
	version: 'v1.3.0',
	text: 'Tighten hero spacing',
	requestId: 'req-comment-1',
	part: 'part-hero',
	page: 'page-home'
};
const json = (body: unknown, status = 200) =>
	Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });
const check = (actorId: string, sel: Parameters<typeof checkScopedAccess>[0]['selection']) =>
	checkScopedAccess({
		requester: { id: actorId, kind: 'person' },
		project: PROJECT,
		selection: sel
	});
const makeStore = () => ({
	comments: [] as StoredCommentRecord[],
	bundles: {} as Record<string, CommentTaskBundle>
});

function handleCreate(
	store: ReturnType<typeof makeStore>,
	actor: string,
	b: Record<string, string>
) {
	const sel = { partId: b.partId, pageId: b.pageId, versionId: b.versionId, write: true };
	const acc = check(actor, { ...sel, host: b.host, expectedRevision: b.expectedRevision });
	if (!acc.ok) return json({ error: acc.code }, 403);
	const record: StoredCommentRecord = {
		...{ id: b.commentId, projectId: PROJECT.id, partId: b.partId, pageId: b.pageId },
		...{ versionId: b.versionId, body: b.body, authorId: actor, authorKind: 'person' as const },
		...{ revision: PROJECT.revision, status: 'waiting' as const, visible: true },
		createdAt: '2026-12-20T15:00:00Z'
	};
	const key = deriveCommentIntentKey(PROJECT.id, PROJECT.revision, [record.id], b.idempotencyKey);
	const out = makeTaskIntent({
		...{ scopedAccess: acc.data, project: PROJECT, comments: [record], idempotencyKey: key },
		...{ selection: sel, existingBundles: store.bundles }
	});
	if (!out.ok) return json({ error: out.code }, 409);
	if (!out.data.replayed) {
		store.comments.push(record);
		store.bundles[out.data.idempotencyKey] = out.data;
	}
	return json({ comment: record, bundle: out.data }, out.data.replayed ? 200 : 202);
}

function handleReply(
	store: ReturnType<typeof makeStore>,
	actor: string,
	id: string,
	b: Record<string, string>
) {
	const acc = check(actor, { host: b.host, expectedRevision: b.expectedRevision, write: true });
	const cur = store.comments.find((c) => c.id === id);
	if (!acc.ok || !cur) return json({ error: acc.ok ? 'not-found' : acc.code }, acc.ok ? 404 : 403);
	const res = applyStatusIntent({
		scopedAccess: acc.data,
		comment: cur,
		desiredStatus: 'updated',
		expectedRevision: b.expectedRevision
	});
	if (!res.ok) return json({ error: res.code }, 409);
	cur.status = 'updated';
	cur.replies = [
		...(cur.replies ?? []),
		{
			...cur,
			id: `reply-${b.idempotencyKey}`,
			commentId: cur.id,
			authorId: actor,
			authorKind: 'person',
			body: b.body
		}
	];
	return json({ comment: cur, status: res.data, replayed: false });
}

function handleGet(store: ReturnType<typeof makeStore>, actor: string, url: URL) {
	const acc = check(actor, { host: url.searchParams.get('host') ?? undefined, write: false });
	if (!acc.ok) return json({ error: acc.code }, 403);
	const selection = { versionId: url.searchParams.get('version') ?? undefined };
	const out = projectComments({ scopedAccess: acc.data, comments: store.comments, selection });
	return out.ok ? json(out.data) : json({ error: out.code }, 409);
}

function makeFetcher(store: ReturnType<typeof makeStore>, actor: string | null) {
	return async (input: string, init?: RequestInit): Promise<Response> => {
		if (!actor || actor !== PROJECT.ownerId) return json({ error: 'not-found' }, 404);
		const url = new URL(input, 'https://hub.example');
		if ((init?.method ?? 'GET') !== 'POST') return handleGet(store, actor, url);
		const b = JSON.parse(String(init?.body ?? '{}')) as Record<string, string>;
		const reply = /\/comments\/([^/]+)\/reply$/.exec(url.pathname);
		return reply
			? handleReply(store, actor, decodeURIComponent(reply[1]), b)
			: handleCreate(store, actor, b);
	};
}

test('enforces owner gating and host allowlist fail-closed', async () => {
	const store = makeStore();
	const opts = { projectId: 'proj-alpha', environment: STAGING };
	for (const actor of ['other-user', null]) {
		const res = await readProjectAppComments({
			...opts,
			allowedHosts: ALLOWED,
			fetcher: makeFetcher(store, actor)
		});
		expect(res).toMatchObject({
			ok: false,
			reason: 'not-found',
			status: 404,
			ownerGated: true,
			comments: { canComment: false, messages: [], openCount: 0 }
		});
	}
	await expect(
		submitProjectAppComment({
			submission: { ...SUB, requestId: 'req-non-owner-1' },
			environment: STAGING,
			allowedHosts: ALLOWED,
			fetcher: makeFetcher(store, 'other-user')
		})
	).rejects.toThrow('404');
	const spy = vi.fn();
	for (const allowedHosts of [['evil.test'], []]) {
		expect(await readProjectAppComments({ ...opts, allowedHosts, fetcher: spy })).toMatchObject({
			ok: false,
			reason: 'host-blocked'
		});
	}
	expect(spy).not.toHaveBeenCalled();
});

test('sends comment, verifies typed receipt, isolates env/version, reads reply', async () => {
	const fetcher = makeFetcher(makeStore(), 'owner-1');
	const send = (submission: typeof SUB & { threadId?: string }) =>
		submitProjectAppComment({ submission, environment: STAGING, allowedHosts: ALLOWED, fetcher });
	const read = (environment: AppEnvironmentItem) =>
		readProjectAppComments({
			projectId: 'proj-alpha',
			environment,
			allowedHosts: ALLOWED,
			fetcher
		});
	expect(await send(SUB)).toMatchObject({
		...{ state: 'shared', kind: 'comment', commentId: 'req-comment-1', replayed: false },
		...{ versionId: appCommentVersionId(STAGING), revision: 'rev-7', partId: 'part-hero' },
		taskIntentId: 'task-intent:proj-alpha:req-comment-1'
	});
	expect((await send(SUB)).replayed).toBe(true);
	expect((await read(STAGING)).comments.openByPart?.get('part-hero')).toBe(1);
	expect((await read(STAGING)).comments).toMatchObject({ canComment: true, openCount: 1 });
	expect((await read(PROD)).comments).toMatchObject({ messages: [], openCount: 0 });
	expect(
		await send({
			...SUB,
			text: 'Adjusted to 16px.',
			requestId: 'req-reply-1',
			threadId: 'req-comment-1'
		})
	).toMatchObject({ kind: 'reply', commentId: 'reply-req-reply-1' });
	expect((await read(STAGING)).comments.messages.map((m) => [m.id, m.text])).toEqual([
		['req-comment-1', 'Tighten hero spacing'],
		['reply-req-reply-1', 'Adjusted to 16px.']
	]);
});
