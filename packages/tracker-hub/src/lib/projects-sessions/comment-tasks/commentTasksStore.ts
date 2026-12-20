import { applyItemProjection } from '../store/applyItemProjection';
import type {
	CommentTaskCreateResult,
	CommentTaskIntentInput,
	CommentTaskReceipt,
	StoredCommentTaskReceipt
} from './commentTasks.types';
import { buildPassiveItemFields, nextMonotonicHlc, projectReceipt } from './commentTasksProjection';

const commentTasksSchemaSql = `
CREATE TABLE IF NOT EXISTS comment_task_receipts (
	idempotency_key TEXT PRIMARY KEY,
	project_id TEXT NOT NULL,
	tracker_project TEXT NOT NULL,
	comment_id TEXT NOT NULL,
	revision TEXT NOT NULL,
	part_id TEXT NOT NULL,
	page_id TEXT NOT NULL,
	version_id TEXT NOT NULL,
	requester_id TEXT NOT NULL,
	agent_id TEXT NOT NULL,
	compare_version TEXT,
	payload_hash TEXT NOT NULL,
	receipt_id TEXT NOT NULL,
	task_id TEXT NOT NULL,
	recorded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS comment_task_receipts_project
	ON comment_task_receipts(project_id, idempotency_key);
`;

const encoder = new TextEncoder();

/** Computes a stable SHA-256 hex digest over normalized immutable comment-task fields. */
export async function hashCommentTaskIntent(input: CommentTaskIntentInput): Promise<string> {
	const canonical = JSON.stringify([
		input.projectId,
		input.commentId,
		input.partId,
		input.pageId,
		input.versionId,
		input.revision,
		input.requesterId,
		input.agentId,
		input.title,
		input.summary,
		input.compareVersion ?? null
	]);
	const digest = await crypto.subtle.digest('SHA-256', encoder.encode(canonical));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Creates a durable passive Tracker item and receipt once per idempotencyKey. */
export function createCommentTask(
	storage: DurableObjectStorage,
	input: {
		intent: CommentTaskIntentInput;
		trackerProject: string;
		payloadHash: string;
		hubNode: string;
		now: number;
	}
): { result: CommentTaskCreateResult; created: boolean } {
	return storage.transactionSync(() => {
		const { sql } = storage;
		sql.exec(commentTasksSchemaSql);
		const existing = sql
			.exec<StoredCommentTaskReceipt>(
				'SELECT * FROM comment_task_receipts WHERE idempotency_key = ?',
				input.intent.idempotencyKey
			)
			.toArray()[0];
		if (existing) return resolveExistingReceipt(sql, existing, input);
		const receipt = insertItemAndReceipt(sql, input);
		return { created: true, result: { status: 202 as const, receipt } };
	});
}

/** Reads the live receipt progression for a scoped projectId + idempotencyKey pair. */
export function readCommentTaskReceipt(
	sql: SqlStorage,
	projectId: string,
	idempotencyKey: string
): CommentTaskReceipt | undefined {
	sql.exec(commentTasksSchemaSql);
	const row = sql
		.exec<StoredCommentTaskReceipt>(
			'SELECT * FROM comment_task_receipts WHERE idempotency_key = ? AND project_id = ?',
			idempotencyKey,
			projectId
		)
		.toArray()[0];
	return row ? projectReceipt(sql, row, false) : undefined;
}

function resolveExistingReceipt(
	sql: SqlStorage,
	existing: StoredCommentTaskReceipt,
	input: { intent: CommentTaskIntentInput; trackerProject: string; payloadHash: string }
): { result: CommentTaskCreateResult; created: boolean } {
	if (
		existing.project_id !== input.intent.projectId ||
		existing.tracker_project !== input.trackerProject ||
		existing.payload_hash !== input.payloadHash
	) {
		return { created: false, result: { status: 409, error: 'idempotency key conflict' } };
	}
	return { created: false, result: { status: 200, receipt: projectReceipt(sql, existing, true) } };
}

function insertItemAndReceipt(
	sql: SqlStorage,
	input: {
		intent: CommentTaskIntentInput;
		trackerProject: string;
		payloadHash: string;
		hubNode: string;
		now: number;
	}
): CommentTaskReceipt {
	const { intent, trackerProject, payloadHash, hubNode, now } = input;
	const suffix = payloadHash.slice(0, 16);
	const taskId = `cmt-${suffix}`;
	const receiptId = `rcpt-${suffix}`;
	const recordedAt = new Date(now).toISOString();
	const fields = buildPassiveItemFields(intent, trackerProject);
	writeIntakeOp(sql, { taskId, fields, intent, hubNode, now });
	writeReceiptRow(sql, { ...input, taskId, receiptId, recordedAt });
	return {
		receiptId,
		taskId,
		idempotencyKey: intent.idempotencyKey,
		projectId: intent.projectId,
		commentId: intent.commentId,
		revision: intent.revision,
		state: 'queued',
		replayed: false,
		recordedAt,
		...(intent.compareVersion ? { compareVersion: intent.compareVersion } : {})
	};
}

function writeIntakeOp(
	sql: SqlStorage,
	input: {
		taskId: string;
		fields: Record<string, unknown>;
		intent: CommentTaskIntentInput;
		hubNode: string;
		now: number;
	}
): void {
	const hlc = nextMonotonicHlc(sql, input.now, input.hubNode);
	const opId = `comment-task:${input.intent.idempotencyKey}`;
	sql.exec(
		`INSERT INTO ops(op_id, item_id, fields, hlc, node, received_at, actor)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`,
		opId,
		input.taskId,
		JSON.stringify(input.fields),
		hlc,
		input.hubNode,
		input.now,
		input.intent.requesterId
	);
	applyItemProjection(sql, {
		op_id: opId,
		item_id: input.taskId,
		fields: input.fields,
		hlc,
		node: input.hubNode,
		actor: input.intent.requesterId
	});
}

function writeReceiptRow(
	sql: SqlStorage,
	input: {
		intent: CommentTaskIntentInput;
		trackerProject: string;
		payloadHash: string;
		taskId: string;
		receiptId: string;
		recordedAt: string;
	}
): void {
	const { intent } = input;
	sql.exec(
		`INSERT INTO comment_task_receipts (
			idempotency_key, project_id, tracker_project, comment_id, revision,
			part_id, page_id, version_id, requester_id, agent_id, compare_version,
			payload_hash, receipt_id, task_id, recorded_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		intent.idempotencyKey,
		intent.projectId,
		input.trackerProject,
		intent.commentId,
		intent.revision,
		intent.partId,
		intent.pageId,
		intent.versionId,
		intent.requesterId,
		intent.agentId,
		intent.compareVersion ?? null,
		input.payloadHash,
		input.receiptId,
		input.taskId,
		input.recordedAt
	);
}
