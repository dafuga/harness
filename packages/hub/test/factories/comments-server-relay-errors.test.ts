import { expect, test } from 'vitest';
import {
	applyStatusIntent,
	checkScopedAccess,
	commentsGateway,
	verifyCommentTaskReceipt
} from '../../src/lib/factories/CommentsServerFactory';
import type { StoredCommentRecord } from '../../src/lib/factories/CommentsServerFactory.types';
import { serveCommentsServer } from '../../src/routes/api/projects/[project]/comments/serveComments';
import {
	commentsObjectKey,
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
	postComment,
	project,
	RECORDED_AT,
	sessionFor
} from './comments-server-relay.fixture';

const params = { project: project.id };

test('fails closed when gateway is unconfigured and avoids blind retry on ambiguous send', async () => {
	const { bucket } = makeBucket();
	await seedOwnerCommentsProject(bucket, 'owner-1', project);
	const tracker = makeTrackerFixture();
	const unconfigured = await serveCommentsServer(
		postComment(`/api/projects/${project.id}/comments`, basePayload({ sendToSession: true })),
		'create',
		{
			ownerId: 'owner-1',
			sessions: sessionFor('owner-1'),
			store: createOwnerCommentsStore(bucket, 'owner-1'),
			relay: { gateway: null, fetcher: tracker.fetcher, now: NOW }
		},
		params
	);
	expect(unconfigured.status).toBe(503);
	expect(await unconfigured.json()).toMatchObject({ error: 'TRACKER_UNAVAILABLE', receipt: null });

	tracker.failNextPost(500);
	const relay = { gateway: commentsGateway(GATEWAY_JSON), fetcher: tracker.fetcher, now: NOW };
	const deps = () => ({
		ownerId: 'owner-1',
		sessions: sessionFor('owner-1'),
		store: createOwnerCommentsStore(bucket, 'owner-1'),
		relay
	});
	const ambiguous = await serveCommentsServer(
		postComment(`/api/projects/${project.id}/comments`, basePayload({ sendToSession: true })),
		'create',
		deps(),
		params
	);
	expect(ambiguous.status).toBe(503);
	expect(await ambiguous.json()).toMatchObject({
		error: 'RELAY_UNCONFIRMED',
		comment: { progressStage: 'sent', status: 'waiting' },
		receipt: null
	});
	const blocked = await serveCommentsServer(
		postComment(`/api/projects/${project.id}/comments`, basePayload({ sendToSession: true })),
		'create',
		deps(),
		params
	);
	expect(blocked.status).toBe(503);
	expect(tracker.stats().postCount).toBe(1);
});

function sampleComment(): StoredCommentRecord {
	return {
		id: 'cmt-compare-01',
		projectId: project.id,
		partId: 'part-download-bar',
		pageId: 'page-downloads',
		versionId: 'staging::2.15.1',
		authorId: 'owner-1',
		body: 'Fix bar',
		revision: project.revision,
		status: 'working',
		visible: true,
		createdAt: RECORDED_AT
	};
}

test('rejects unverified receipt evidence and mismatched applyStatusIntent versions', () => {
	const expected = {
		idempotencyKey: 'cmp-key-0001',
		projectId: project.id,
		commentId: 'cmt-compare-01',
		revision: project.revision,
		taskId: 'tsk-46xrp0-01'
	};
	const unverifiedReceipt = {
		receiptId: 'r-bad',
		taskId: 'tsk-46xrp0-01',
		idempotencyKey: 'cmp-key-0001',
		projectId: project.id,
		commentId: 'cmt-compare-01',
		revision: project.revision,
		state: 'updated',
		replayed: false,
		recordedAt: RECORDED_AT,
		version: '2.15.2',
		evidence: { ...makeEvidence(), verified: false }
	};
	expect(verifyCommentTaskReceipt(unverifiedReceipt, expected)).toMatchObject({
		ok: false,
		code: 'EVIDENCE_REQUIRED'
	});
	for (const patch of [
		{ taskId: 'other-task' },
		{ revision: 'other-revision' },
		{ version: '2.15.3' },
		{ projectId: 'other-project' },
		{ commentId: 'other-comment' }
	]) {
		const receipt = { ...unverifiedReceipt, evidence: { ...makeEvidence(), ...patch } };
		expect(verifyCommentTaskReceipt(receipt, expected)).toMatchObject({
			ok: false,
			code: 'EVIDENCE_REQUIRED',
			message: 'Verified evidence does not match the comment task scope.'
		});
	}
	const selection = {
		host: 'staging.buildflexity.example',
		write: true,
		expectedRevision: project.revision
	};
	const access = checkScopedAccess({
		requester: { id: 'owner-1', kind: 'person' },
		project,
		selection
	});
	if (!access.ok) throw new Error('expected scoped access');
	const comment = sampleComment();
	expect(
		applyStatusIntent({
			scopedAccess: access.data,
			comment,
			desiredStatus: 'updated',
			updatedVersion: '2.15.2'
		})
	).toMatchObject({ ok: false, code: 'REVISION_CONFLICT' });
	expect(
		applyStatusIntent({
			scopedAccess: access.data,
			comment,
			desiredStatus: 'updated',
			updatedVersion: '2.15.2',
			verifiedEvidence: makeEvidence()
		})
	).toMatchObject({ ok: true, data: { status: 'updated' } });
});

test('reads legacy schemaVersion 1 R2 documents that omit receipts', async () => {
	const { bucket, raw } = makeBucket();
	await seedOwnerCommentsProject(bucket, 'owner-1', project);
	const store = createOwnerCommentsStore(bucket, 'owner-1');
	await store.saveComment?.({
		id: 'cmt-legacy-1',
		projectId: project.id,
		partId: 'part-1',
		pageId: 'page-1',
		versionId: 'staging::2.15.0',
		authorId: 'owner-1',
		body: 'Legacy comment',
		revision: project.revision,
		status: 'waiting',
		visible: true,
		createdAt: RECORDED_AT
	});
	const objKey = await commentsObjectKey('owner-1', project.id);
	const legacy = JSON.parse(raw.get(objKey)!) as Record<string, unknown>;
	delete legacy.receipts;
	await bucket.put(objKey, JSON.stringify(legacy));
	const loaded = await createOwnerCommentsStore(bucket, 'owner-1').listComments(project.id);
	expect(loaded[0]?.id).toBe('cmt-legacy-1');
});
