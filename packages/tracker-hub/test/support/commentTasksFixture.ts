import { expect } from 'vitest';
import { COMMENT_TASKS_OWNER_PATH } from '../../src/lib/projects-sessions/comment-tasks/commentTasksRoutes';
import { startHubWorker, type HubWorkerFixture } from './hubWorkerFixture';

export const adminToken = 'synthetic-comments-admin-token-32b';
export const ownerSecret = 'synthetic-comments-owner-secret-32b';
export const otherSecret = 'synthetic-comments-other-secret-32b';
export const sharedSecret = 'synthetic-comments-shared-secret-32b';
export const ownerNode = 'daniel-primary-mbp';
export const projectMap = JSON.stringify({
	'proj-buildflexity': 'BuildFlexity',
	'proj-other': 'OtherProject'
});

const RECEIPT_KEYS = new Set([
	'receiptId',
	'taskId',
	'idempotencyKey',
	'projectId',
	'commentId',
	'revision',
	'state',
	'replayed',
	'recordedAt',
	'compareVersion',
	'version',
	'evidence',
	'reason'
]);

const EVIDENCE_KEYS = new Set([
	'kind',
	'ref',
	'verifiedAt',
	'verified',
	'version',
	'taskId',
	'projectId',
	'commentId',
	'revision'
]);

function buildCommentVars(opts: { projects?: string; owner?: string }): Record<string, string> {
	const vars: Record<string, string> = {};
	const owner = opts.owner === undefined ? ownerNode : opts.owner;
	const projects = opts.projects === undefined ? projectMap : opts.projects;
	if (owner) vars.TRACKER_COMMENT_OWNER_NODE = owner;
	if (projects) vars.TRACKER_COMMENT_PROJECTS = projects;
	return vars;
}

export function startCommentTasksWorker(
	opts: { projects?: string; owner?: string; persistPath?: string } = {}
) {
	return startHubWorker({
		syncSecret: sharedSecret,
		importToken: adminToken,
		persistPath: opts.persistPath,
		nodeSecrets: {
			TRACKER_NODE_SECRET_DANIEL_PRIMARY_MBP: ownerSecret,
			TRACKER_NODE_SECRET_OTHER: otherSecret
		},
		vars: buildCommentVars(opts)
	});
}

export function intentPayload(overrides: Record<string, unknown> = {}) {
	return {
		kind: 'comment-task-intent',
		idempotencyKey: 'cmp-key-0001',
		projectId: 'proj-buildflexity',
		commentId: 'cmt-compare-01',
		partId: 'part-download-bar',
		pageId: 'page-downloads',
		versionId: 'staging::2.15.1',
		revision: 'rev-42',
		requesterId: 'owner-1',
		agentId: 'agent-bf-1',
		title: 'Fix\u0007 download progress',
		summary: 'Make download progress\n\x07 clearer $(rm -rf /)',
		compareVersion: 'prod 2.14.2',
		...overrides
	};
}

export const ownerPost = (hub: HubWorkerFixture, body: unknown) =>
	hub.send({
		method: 'POST',
		path: COMMENT_TASKS_OWNER_PATH,
		node: ownerNode,
		secret: ownerSecret,
		text: JSON.stringify(body)
	});

export const ownerGet = (hub: HubWorkerFixture, projectId: string, idempotencyKey: string) => {
	const query = new URLSearchParams({ projectId, idempotencyKey });
	return hub.send({
		method: 'GET',
		path: `${COMMENT_TASKS_OWNER_PATH}?${query}`,
		node: ownerNode,
		secret: ownerSecret
	});
};

export function assertStrictReceiptShape(receipt: Record<string, unknown>) {
	for (const key of Object.keys(receipt)) {
		expect(RECEIPT_KEYS.has(key), `unexpected receipt key: ${key}`).toBe(true);
	}
	if (receipt.evidence && typeof receipt.evidence === 'object') {
		for (const key of Object.keys(receipt.evidence as Record<string, unknown>)) {
			expect(EVIDENCE_KEYS.has(key), `unexpected evidence key: ${key}`).toBe(true);
		}
	}
}

export async function seedItemState(
	hub: HubWorkerFixture,
	taskId: string,
	patch: Record<string, unknown>
) {
	const row = (
		await hub.query<{ state: string }>('SELECT state FROM items WHERE id = ?', taskId)
	)[0];
	const next = { ...(JSON.parse(row.state) as Record<string, unknown>), ...patch };
	await hub.query('UPDATE items SET state = ? WHERE id = ?', JSON.stringify(next), taskId);
}
