import { expect, test } from 'vitest';
import {
	applyStatusIntent,
	checkScopedAccess,
	makeTaskIntent,
	projectComments
} from '../../src/lib/factories/CommentsServerFactory';
import type {
	CommentProjectRecord,
	StoredCommentRecord
} from '../../src/lib/factories/CommentsServerFactory.types';

const project: CommentProjectRecord = {
	id: 'proj-harbor',
	ownerId: 'owner-1',
	memberIds: ['editor-1'],
	allowedHosts: ['hub.harbor.example'],
	revision: 'rev-10',
	agents: [{ id: 'agent-harbor-1', projectId: 'proj-harbor', available: true }]
};

const baseComment = (
	id: string,
	overrides: Partial<StoredCommentRecord> = {}
): StoredCommentRecord => ({
	id,
	projectId: 'proj-harbor',
	partId: 'part-hero',
	pageId: 'page-home',
	versionId: 'v18',
	authorId: 'owner-1',
	body: `Note ${id}`,
	revision: 'rev-10',
	status: 'waiting',
	visible: true,
	createdAt: '2026-12-20T10:00:00.000Z',
	...overrides
});

const makeReply = () => {
	const base = baseComment('c-1');
	return {
		...base,
		id: 'r-1',
		commentId: 'c-1',
		authorId: 'agent-harbor-1',
		authorKind: 'agent' as const,
		body: 'Updated spacing',
		createdAt: '2026-12-20T10:01:00.000Z'
	};
};

const sampleComments: StoredCommentRecord[] = [
	baseComment('c-2', { authorId: 'editor-1', sequence: 2 }),
	baseComment('c-1', { sequence: 1, replies: [makeReply()] }),
	baseComment('c-hidden', { visible: false }),
	baseComment('c-other', { projectId: 'proj-other', authorId: 'outsider' })
];

const host = 'hub.harbor.example';
const accessFail = (
	requester: Parameters<typeof checkScopedAccess>[0]['requester'],
	selection: Parameters<typeof checkScopedAccess>[0]['selection']
) => checkScopedAccess({ requester, project, selection });

test('fails closed on missing requester, non-members, unauthorized host, readonly writes and stale revision', () => {
	expect(accessFail(null, { host })).toMatchObject({ ok: false, code: 'SCOPE_UNAUTHORIZED' });
	expect(accessFail({ id: 'outsider' }, { host })).toMatchObject({
		ok: false,
		code: 'PROJECT_FORBIDDEN'
	});
	expect(accessFail({ id: 'editor-1' }, { host: 'evil.example' })).toMatchObject({
		ok: false,
		code: 'SCOPE_UNAUTHORIZED'
	});
	expect(
		accessFail(
			{ id: 'editor-1', roles: ['viewer'] },
			{ host, write: true, expectedRevision: 'rev-10' }
		)
	).toMatchObject({ ok: false, code: 'SCOPE_UNAUTHORIZED' });
	expect(
		accessFail({ id: 'owner-1' }, { host, write: true, expectedRevision: 'rev-9' })
	).toMatchObject({ ok: false, code: 'REVISION_CONFLICT' });
	expect(
		checkScopedAccess({
			requester: { id: 'owner-1' },
			project: { ...project, allowedHosts: [] },
			selection: { host }
		})
	).toMatchObject({ ok: false, code: 'SCOPE_UNAUTHORIZED' });
	expect(
		checkScopedAccess({
			requester: { id: 'owner-1' },
			project: { ...project, allowedHosts: undefined },
			selection: { host }
		})
	).toMatchObject({ ok: false, code: 'SCOPE_UNAUTHORIZED' });
	expect(
		checkScopedAccess({
			requester: { id: 'owner-1', allowedHosts: [] },
			project,
			selection: { host }
		})
	).toMatchObject({ ok: false, code: 'SCOPE_UNAUTHORIZED' });
});

test('projects visible scoped comments in deterministic order and returns empty when denied', () => {
	const denied = projectComments({
		scopedAccess: { authorized: false },
		comments: sampleComments,
		selection: { partId: 'part-hero' }
	});
	expect(denied).toEqual({ ok: true, data: { comments: [], replies: [] } });
	const access = checkScopedAccess({
		requester: { id: 'editor-1' },
		project,
		selection: { host: 'hub.harbor.example', write: false }
	});
	expect(access.ok).toBe(true);
	if (!access.ok) return;
	const projected = projectComments({
		scopedAccess: access.data,
		comments: sampleComments,
		selection: { partId: 'part-hero', pageId: 'page-home', versionId: 'v18' }
	});
	expect(projected.ok).toBe(true);
	if (!projected.ok) return;
	expect(projected.data.comments.map((c) => c.id)).toEqual(['c-1', 'c-2']);
	expect(projected.data.replies.map((r) => r.id)).toEqual(['r-1']);
});

function accessFor(id: string, kind: 'person' | 'agent' = 'person', write = true) {
	const selection = { host, write, expectedRevision: 'rev-10' };
	const res = checkScopedAccess({ requester: { id, kind }, project, selection });
	if (!res.ok) throw new Error(`expected access for ${id}`);
	return res.data;
}

test('creates ordered idempotent typed task and wake intents', () => {
	const access = accessFor('owner-1');
	const selection = { partId: 'part-hero', pageId: 'page-home', write: true };
	const created = makeTaskIntent({
		scopedAccess: access,
		project,
		selection,
		comments: [sampleComments[0], sampleComments[1]],
		idempotencyKey: 'bundle-key-01'
	});
	expect(created.ok).toBe(true);
	if (!created.ok) return;
	expect(created.data.commentIds).toEqual(['c-1', 'c-2']);
	expect(
		created.data.taskIntents.map((t) => [t.commentId, t.order, t.typedIntentOnly, t.liveCall])
	).toEqual([
		['c-1', 0, true, false],
		['c-2', 1, true, false]
	]);
	expect(created.data.agentWakeIntents.every((w) => w.agentId === 'agent-harbor-1')).toBe(true);
	const replay = makeTaskIntent({
		scopedAccess: access,
		project,
		selection,
		comments: [sampleComments[1], sampleComments[0]],
		idempotencyKey: 'bundle-key-01',
		existingBundles: { 'bundle-key-01': created.data }
	});
	expect(replay).toMatchObject({ ok: true, data: { replayed: true } });
});

test('rejects reused idempotency keys with mismatched payload and reports no free agent', () => {
	const access = accessFor('owner-1');
	const selection = { partId: 'part-hero', pageId: 'page-home', write: true };
	const created = makeTaskIntent({
		scopedAccess: access,
		project,
		selection,
		comments: [sampleComments[0], sampleComments[1]],
		idempotencyKey: 'bundle-key-01'
	});
	if (!created.ok) throw new Error('expected task bundle');
	expect(
		makeTaskIntent({
			scopedAccess: access,
			project,
			selection: { ...selection, commentIds: ['c-1'] },
			comments: [sampleComments[1]],
			idempotencyKey: 'bundle-key-01',
			existingBundles: { 'bundle-key-01': created.data }
		})
	).toMatchObject({ ok: false, code: 'REVISION_CONFLICT' });
	const busy = { ...project, agents: [{ ...project.agents![0], available: false }] };
	expect(
		makeTaskIntent({
			scopedAccess: access,
			project: busy,
			selection,
			comments: [sampleComments[1]]
		})
	).toMatchObject({ ok: false, code: 'NO_AGENT_FREE', status: 'waiting' });
});

test('enforces person-only resolution and reply-driven status projection', () => {
	const agent = accessFor('editor-1', 'agent');
	const person = accessFor('owner-1', 'person');
	expect(
		applyStatusIntent({
			scopedAccess: agent,
			comment: sampleComments[1],
			desiredStatus: 'resolved'
		})
	).toMatchObject({ ok: false, code: 'AGENT_RESOLVE_FORBIDDEN' });
	expect(applyStatusIntent({ scopedAccess: agent, comment: sampleComments[1] })).toMatchObject({
		ok: true,
		data: { status: 'answered' }
	});
	expect(
		applyStatusIntent({
			scopedAccess: person,
			comment: sampleComments[1],
			desiredStatus: 'resolved'
		})
	).toMatchObject({ ok: true, data: { status: 'resolved', by: 'person', changed: true } });
	expect(
		applyStatusIntent({
			scopedAccess: agent,
			comment: { ...sampleComments[1], status: 'resolved' },
			desiredStatus: 'working'
		})
	).toMatchObject({ ok: false, code: 'AGENT_RESOLVE_FORBIDDEN' });
});
