import { expect, test } from 'vitest';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { COMMENT_TASKS_OWNER_PATH } from '../src/lib/projects-sessions/comment-tasks/commentTasksRoutes';
import {
	adminToken,
	intentPayload,
	otherSecret,
	ownerGet,
	ownerNode,
	ownerPost,
	ownerSecret,
	sharedSecret,
	startCommentTasksWorker
} from './support/commentTasksFixture';

async function assertRejectedCallers(hub: Awaited<ReturnType<typeof startCommentTasksWorker>>) {
	const payload = intentPayload();
	expect((await hub.fetch(COMMENT_TASKS_OWNER_PATH)).status).toBe(401);
	expect(
		(await hub.fetch(COMMENT_TASKS_OWNER_PATH, { method: 'POST', body: JSON.stringify(payload) }))
			.status
	).toBe(401);
	const sharedRes = await hub.send({
		method: 'POST',
		path: COMMENT_TASKS_OWNER_PATH,
		node: 'unscoped',
		secret: sharedSecret,
		text: JSON.stringify(payload)
	});
	expect(sharedRes.status).toBe(401);
	const wrongNodePost = await hub.send({
		method: 'POST',
		path: COMMENT_TASKS_OWNER_PATH,
		node: 'other',
		secret: otherSecret,
		text: JSON.stringify(payload)
	});
	expect(wrongNodePost.status).toBe(403);
	const wrongNodeGet = await hub.send({
		method: 'GET',
		path: `${COMMENT_TASKS_OWNER_PATH}?projectId=proj-buildflexity&idempotencyKey=cmp-key-0001`,
		node: 'other',
		secret: otherSecret
	});
	expect(wrongNodeGet.status).toBe(403);
}

test('MOCK comment-tasks enforces signed owner gate, revocation, and fail-closed project mapping', async () => {
	const hub = await startCommentTasksWorker();
	try {
		await assertRejectedCallers(hub);
		expect((await ownerPost(hub, intentPayload({ projectId: 'proj-unmapped' }))).status).toBe(403);
		expect((await ownerGet(hub, 'proj-unmapped', 'cmp-key-0001')).status).toBe(403);
		const putAuth = new TrackerSyncAuthService(ownerSecret).authorizationHeader(
			{ method: 'PUT', pathAndQuery: COMMENT_TASKS_OWNER_PATH },
			Date.now()
		);
		const putRes = await hub.fetch(COMMENT_TASKS_OWNER_PATH, {
			method: 'PUT',
			headers: { authorization: putAuth, 'x-tracker-node': ownerNode }
		});
		expect(putRes.status).toBe(405);
		const revokeRes = await hub.fetch('/admin/revoke', {
			method: 'POST',
			headers: { authorization: `Bearer ${adminToken}` },
			body: JSON.stringify({ node: ownerNode })
		});
		expect(revokeRes.status).toBe(200);
		expect((await ownerPost(hub, intentPayload())).status).toBe(401);
	} finally {
		await hub.stop();
	}
});

test('MOCK comment-tasks fails closed when owner node and project map are unconfigured', async () => {
	const unconfigured = await startCommentTasksWorker({ projects: '', owner: '' });
	try {
		expect((await ownerPost(unconfigured, intentPayload())).status).toBe(403);
	} finally {
		await unconfigured.stop();
	}
});

test('MOCK comment-tasks rejects arbitrary commands, model fields, oversized bodies, and bad keys', async () => {
	const hub = await startCommentTasksWorker();
	try {
		expect((await ownerPost(hub, intentPayload({ command: 'rm -rf /' }))).status).toBe(400);
		expect((await ownerPost(hub, intentPayload({ model: 'gpt-paid-max' }))).status).toBe(400);
		expect((await ownerPost(hub, intentPayload({ auto: 'launch-now' }))).status).toBe(400);
		expect((await ownerPost(hub, intentPayload({ kind: 'exec-shell' }))).status).toBe(400);
		expect((await ownerPost(hub, intentPayload({ idempotencyKey: 'bad' }))).status).toBe(400);
		expect((await ownerPost(hub, intentPayload({ summary: 'x'.repeat(20_000) }))).status).toBe(413);
		expect((await ownerGet(hub, 'proj-buildflexity', 'bad')).status).toBe(400);
		expect((await ownerGet(hub, 'proj-buildflexity', 'cmp-missing-001')).status).toBe(404);
		expect(await hub.query('SELECT id FROM items')).toHaveLength(0);
	} finally {
		await hub.stop();
	}
});
