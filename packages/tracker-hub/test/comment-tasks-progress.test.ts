import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import type { HubWorkerFixture } from './support/hubWorkerFixture';
import {
	assertStrictReceiptShape,
	intentPayload,
	ownerGet,
	ownerPost,
	seedItemState,
	startCommentTasksWorker
} from './support/commentTasksFixture';

async function assertPassiveStoredItem(hub: HubWorkerFixture, taskId: string) {
	const stored = (
		await hub.query<{ state: string }>('SELECT state FROM items WHERE id = ?', taskId)
	)[0];
	const state = JSON.parse(stored.state) as Record<string, unknown>;
	expect(state).toMatchObject({
		title: 'Fix download progress',
		project: 'BuildFlexity',
		kind: 'comment-task',
		status: 'open',
		owner: 'agent-bf-1',
		source: 'hub-comment-task',
		comment_project_id: 'proj-buildflexity',
		comment_id: 'cmt-compare-01',
		comment_revision: 'rev-42',
		comment_part_id: 'part-download-bar',
		comment_page_id: 'page-downloads',
		comment_version_id: 'staging::2.15.1',
		comment_compare_version: 'prod 2.14.2'
	});
	expect(state.model).toBeUndefined();
	expect(state.auto).toBeUndefined();
	expect(state.launch_target).toBeUndefined();
	const notes = await hub.query<{ text: string }>(
		'SELECT text FROM item_notes WHERE item_id = ?',
		taskId
	);
	expect(notes[0]?.text).toContain('Make download progress clearer $(rm -rf /)');
}

async function assertDedupAndIsolation(hub: HubWorkerFixture, taskId: string, receiptId: string) {
	const replayRes = await ownerPost(hub, intentPayload());
	expect(replayRes.status).toBe(200);
	expect(await replayRes.json()).toMatchObject({
		receiptId,
		taskId,
		state: 'queued',
		replayed: true
	});
	expect((await ownerPost(hub, intentPayload({ title: 'Tampered title' }))).status).toBe(409);
	expect((await ownerPost(hub, intentPayload({ projectId: 'proj-other' }))).status).toBe(409);
	expect((await ownerGet(hub, 'proj-other', 'cmp-key-0001')).status).toBe(404);
	expect((await hub.query('SELECT id FROM items')).length).toBe(1);
	expect((await hub.query('SELECT op_id FROM ops')).length).toBe(1);
}

test('MOCK comment-tasks creates passive item once, replays idempotently, isolates projects, and survives restart', async () => {
	const persistPath = mkdtempSync(join(tmpdir(), 'tracker-comment-tasks-'));
	let taskId = '';
	let receiptId = '';
	let hub = await startCommentTasksWorker({ persistPath });
	try {
		const createdRes = await ownerPost(hub, intentPayload());
		expect(createdRes.status).toBe(202);
		expect(createdRes.headers.get('cache-control')).toBe('no-store');
		const created = (await createdRes.json()) as Record<string, unknown>;
		assertStrictReceiptShape(created);
		expect(created).toMatchObject({
			idempotencyKey: 'cmp-key-0001',
			projectId: 'proj-buildflexity',
			commentId: 'cmt-compare-01',
			revision: 'rev-42',
			state: 'queued',
			replayed: false,
			compareVersion: 'prod 2.14.2'
		});
		taskId = String(created.taskId);
		receiptId = String(created.receiptId);
		await assertPassiveStoredItem(hub, taskId);
		await assertDedupAndIsolation(hub, taskId, receiptId);
	} finally {
		await hub.stop();
	}
	hub = await startCommentTasksWorker({ persistPath });
	try {
		const readback = await ownerGet(hub, 'proj-buildflexity', 'cmp-key-0001');
		expect(readback.status).toBe(200);
		expect(await readback.json()).toMatchObject({
			receiptId,
			taskId,
			state: 'queued',
			replayed: false
		});
	} finally {
		await hub.stop();
		rmSync(persistPath, { recursive: true, force: true });
	}
});

async function readReceipt(hub: HubWorkerFixture) {
	const res = await ownerGet(hub, 'proj-buildflexity', 'cmp-key-0001');
	const body = (await res.json()) as Record<string, unknown>;
	assertStrictReceiptShape(body);
	return body;
}

test('MOCK comment-tasks reads back working, refused, answered, and verified updated states without faking versions', async () => {
	const hub = await startCommentTasksWorker();
	try {
		const created = (await (await ownerPost(hub, intentPayload())).json()) as Record<
			string,
			unknown
		>;
		const taskId = String(created.taskId);
		await seedItemState(hub, taskId, { status: 'in_progress' });
		expect(await readReceipt(hub)).toMatchObject({ state: 'working', taskId, replayed: false });
		await seedItemState(hub, taskId, {
			status: 'blocked',
			blocked_reason: 'Part missing in\nnew version'
		});
		expect(await readReceipt(hub)).toMatchObject({
			state: 'refused',
			reason: 'Part missing in new version'
		});
		await seedItemState(hub, taskId, { status: 'done' });
		const answered = await readReceipt(hub);
		expect(answered.state).toBe('answered');
		expect(answered.version).toBeUndefined();
		const baseEv = {
			kind: 'build',
			ref: 'build-9f3c2ab',
			verifiedAt: new Date().toISOString(),
			verified: false,
			version: '2.15.2',
			taskId,
			projectId: 'proj-buildflexity',
			commentId: 'cmt-compare-01',
			revision: 'rev-42'
		};
		await seedItemState(hub, taskId, { comment_evidence: baseEv });
		expect((await readReceipt(hub)).state).toBe('answered');
		await seedItemState(hub, taskId, {
			comment_evidence: { ...baseEv, verified: true, revision: 'rev-other' }
		});
		expect((await readReceipt(hub)).state).toBe('answered');
		const goodEv = { ...baseEv, verified: true };
		await seedItemState(hub, taskId, { comment_evidence: goodEv });
		expect(await readReceipt(hub)).toMatchObject({
			state: 'updated',
			taskId,
			version: '2.15.2',
			evidence: goodEv
		});
	} finally {
		await hub.stop();
	}
});
