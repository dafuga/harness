import { expect, test } from 'vitest';
import {
	commentsGateway,
	sanitizeCommentText
} from '../../src/lib/factories/CommentsServerFactory';
import { serveCommentsServer } from '../../src/routes/api/projects/[project]/comments/serveComments';
import {
	createOwnerCommentsStore,
	seedOwnerCommentsProject
} from '../../src/routes/api/projects/[project]/comments/serveCommentsStore';
import {
	basePayload,
	GATEWAY_JSON,
	makeBucket,
	makeEvidence,
	makeTrackerFixture,
	NOW,
	ORIGIN,
	postComment,
	project,
	sessionFor,
	TRACKER_KEY,
	TRACKER_ORIGIN
} from './comments-server-relay.fixture';

const params = { project: project.id };
const listUrl = `${ORIGIN}/api/projects/${project.id}/comments?host=staging.buildflexity.example&refresh=1`;

async function setupRelayEnv() {
	const { bucket } = makeBucket();
	await seedOwnerCommentsProject(bucket, 'owner-1', project);
	const tracker = makeTrackerFixture();
	const relay = { gateway: commentsGateway(GATEWAY_JSON), fetcher: tracker.fetcher, now: NOW };
	const deps = (id = 'owner-1', kind: 'person' | 'agent' = 'person', ownerId = 'owner-1') => ({
		...(ownerId ? { ownerId } : {}),
		sessions: sessionFor(id, kind),
		store: createOwnerCommentsStore(bucket, 'owner-1'),
		relay
	});
	return { bucket, tracker, deps };
}

test('validates gateway config strictly and sanitizes arbitrary command text', () => {
	expect(commentsGateway('http://tracker.example')).toBeNull();
	expect(
		commentsGateway(
			JSON.stringify({ origin: `${TRACKER_ORIGIN}/sub`, node: 'n', key: TRACKER_KEY })
		)
	).toBeNull();
	expect(
		commentsGateway(JSON.stringify({ origin: TRACKER_ORIGIN, node: 'n', key: 'short' }))
	).toBeNull();
	expect(commentsGateway(GATEWAY_JSON)).toMatchObject({
		origin: TRACKER_ORIGIN,
		node: 'daniel-primary-mbp'
	});
	expect(sanitizeCommentText('Fix\u0000 header\n\tspacing\x7f', 40)).toBe('Fix header spacing');
});

test('rejects arbitrary command fields and keeps plain save typed-intent-only', async () => {
	const { tracker, deps } = await setupRelayEnv();
	const rejected = await serveCommentsServer(
		postComment(`/api/projects/${project.id}/comments`, basePayload({ command: 'rm -rf /' })),
		'create',
		deps(),
		params
	);
	expect(rejected.status).toBe(400);
	const saved = await serveCommentsServer(
		postComment(`/api/projects/${project.id}/comments`, basePayload()),
		'create',
		deps(),
		params
	);
	expect(saved.status).toBe(202);
	expect(await saved.json()).toMatchObject({
		comment: { id: 'cmt-compare-01', status: 'waiting' },
		bundle: { typedIntentOnly: true, liveCall: false, replayed: false }
	});
	expect(tracker.stats().postCount).toBe(0);
});

test('dispatches explicit Send to session idempotently with strict allowlist payload', async () => {
	const { tracker, deps } = await setupRelayEnv();
	await serveCommentsServer(
		postComment(`/api/projects/${project.id}/comments`, basePayload()),
		'create',
		deps(),
		params
	);
	const sent = await serveCommentsServer(
		postComment(
			`/api/projects/${project.id}/comments`,
			basePayload({ sendToSession: true, compareVersion: 'prod 2.14.2' })
		),
		'create',
		deps(),
		params
	);
	expect(sent.status).toBe(202);
	expect(await sent.json()).toMatchObject({
		comment: { id: 'cmt-compare-01', status: 'working', progressStage: 'working' },
		bundle: { typedIntentOnly: true, liveCall: false },
		receipt: { taskId: 'tsk-46xrp0-01', state: 'working', compareVersion: 'prod 2.14.2' }
	});
	expect(Object.keys(tracker.postBodies[0]).sort()).toEqual([
		'agentId',
		'commentId',
		'compareVersion',
		'idempotencyKey',
		'kind',
		'pageId',
		'partId',
		'projectId',
		'requesterId',
		'revision',
		'summary',
		'title',
		'versionId'
	]);
	expect(tracker.postBodies[0].summary).toBe('Make download progress clearer $(rm -rf /)');
	const replay = await serveCommentsServer(
		postComment(`/api/projects/${project.id}/comments`, basePayload({ sendToSession: true })),
		'create',
		deps(),
		params
	);
	expect(replay.status).toBe(200);
	expect(await replay.json()).toMatchObject({
		replayed: true,
		receipt: { taskId: 'tsk-46xrp0-01' }
	});
	expect(tracker.stats().postCount).toBe(1);
});

async function assertVerifiedResolve(deps: Awaited<ReturnType<typeof setupRelayEnv>>['deps']) {
	const resolvePath = `/api/projects/${project.id}/comments/cmt-compare-01/resolve`;
	const body = { expectedRevision: project.revision, host: 'staging.buildflexity.example' };
	const resParams = { project: project.id, comment: 'cmt-compare-01' };
	const masked = await serveCommentsServer(
		postComment(resolvePath, body),
		'resolve',
		deps('agent-member', 'agent'),
		resParams
	);
	expect(masked.status).toBe(404);
	const forbidden = await serveCommentsServer(
		postComment(resolvePath, body),
		'resolve',
		deps('agent-member', 'agent', 'agent-member'),
		resParams
	);
	expect(forbidden.status).toBe(403);
	const resolved = await serveCommentsServer(
		postComment(resolvePath, body),
		'resolve',
		deps(),
		resParams
	);
	expect(await resolved.json()).toMatchObject({
		comment: { status: 'resolved', progressStage: 'shown-in-compare' }
	});
}

test('progresses working to updated with version only on verified evidence and person resolve', async () => {
	const { tracker, deps } = await setupRelayEnv();
	await serveCommentsServer(
		postComment(`/api/projects/${project.id}/comments`, basePayload({ sendToSession: true })),
		'create',
		deps(),
		params
	);
	const prior = tracker.receipts.get('cmp-key-0001')!;
	tracker.receipts.set('cmp-key-0001', { ...prior, state: 'updated', version: '2.15.2' });
	const unverified = await serveCommentsServer(new Request(listUrl), 'list', deps(), params);
	expect(await unverified.json()).toMatchObject({
		comments: [{ id: 'cmt-compare-01', status: 'working', progressStage: 'working' }]
	});
	tracker.receipts.set('cmp-key-0001', {
		...prior,
		receiptId: 'rcpt-2',
		state: 'updated',
		version: '2.15.2',
		evidence: makeEvidence()
	});
	const verified = await serveCommentsServer(new Request(listUrl), 'list', deps(), params);
	expect(await verified.json()).toMatchObject({
		comments: [
			{
				id: 'cmt-compare-01',
				status: 'updated',
				updatedVersion: '2.15.2',
				progressStage: 'version-ready',
				verifiedEvidence: { kind: 'build', ref: 'build-9f3c2ab', verified: true }
			}
		],
		receipts: { 'cmp-key-0001': { taskId: 'tsk-46xrp0-01', state: 'updated', version: '2.15.2' } }
	});
	await assertVerifiedResolve(deps);
});
