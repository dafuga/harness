import type {
	CommentTaskIntentInput,
	CommentTaskReceipt,
	StoredCommentTaskReceipt
} from './commentTasks.types';
import { isPlainRecord, parseVerifiedEvidence, sanitizeCommentText } from './commentTasksEvidence';

/** Passive intake fields only: never sets model, auto, launch, or executable content. */
export function buildPassiveItemFields(
	intent: CommentTaskIntentInput,
	trackerProject: string
): Record<string, unknown> {
	const note = `Comment ${intent.commentId} (${intent.versionId}, ${intent.pageId} / ${intent.partId}): ${intent.summary}`;
	return {
		title: intent.title,
		project: trackerProject,
		kind: 'comment-task',
		status: 'open',
		owner: intent.agentId,
		source: 'hub-comment-task',
		comment_project_id: intent.projectId,
		comment_id: intent.commentId,
		comment_revision: intent.revision,
		comment_part_id: intent.partId,
		comment_page_id: intent.pageId,
		comment_version_id: intent.versionId,
		comment_requester_id: intent.requesterId,
		comment_idempotency_key: intent.idempotencyKey,
		...(intent.compareVersion ? { comment_compare_version: intent.compareVersion } : {}),
		'note+': note
	};
}

/** Computes a monotonic HLC string strictly greater than the latest stored op clock. */
export function nextMonotonicHlc(sql: SqlStorage, now: number, node: string): string {
	const latest = sql
		.exec<{ hlc: string }>('SELECT hlc FROM ops ORDER BY hlc DESC LIMIT 1')
		.toArray()[0]?.hlc;
	let maxMs = Math.max(0, Math.floor(now));
	let maxCounter = -1;
	const match = latest ? /^(\d{15})-(\d{4,6})-/.exec(latest) : null;
	if (match) {
		const ms = Number.parseInt(match[1], 10);
		const counter = Number.parseInt(match[2], 10);
		if (ms > maxMs) {
			maxMs = ms;
			maxCounter = counter;
		} else if (ms === maxMs) {
			maxCounter = counter;
		}
	}
	const nextCounter = maxCounter >= 0 ? maxCounter + 1 : 0;
	return `${String(maxMs).padStart(15, '0')}-${String(nextCounter).padStart(6, '0')}-${node}`;
}

/** Projects live Tracker item status and verified evidence onto a strict receipt shape. */
export function projectReceipt(
	sql: SqlStorage,
	row: StoredCommentTaskReceipt,
	replayed: boolean
): CommentTaskReceipt {
	const state = readItemState(sql, row.task_id);
	const status = typeof state.status === 'string' ? state.status : 'open';
	const base = {
		taskId: row.task_id,
		idempotencyKey: row.idempotency_key,
		projectId: row.project_id,
		commentId: row.comment_id,
		revision: row.revision,
		replayed,
		recordedAt: row.recorded_at,
		...(row.compare_version ? { compareVersion: row.compare_version } : {})
	};
	return applyStatusProgression(base, row.receipt_id, status, state);
}

function applyStatusProgression(
	base: Omit<CommentTaskReceipt, 'receiptId' | 'state'>,
	baseReceiptId: string,
	status: string,
	state: Record<string, unknown>
): CommentTaskReceipt {
	if (status === 'in_progress') {
		return { ...base, receiptId: `${baseReceiptId}:working`, state: 'working' };
	}
	if (status === 'blocked' || status === 'ignored' || status === 'rejected') {
		const reason =
			typeof state.blocked_reason === 'string'
				? sanitizeCommentText(state.blocked_reason, 240)
				: '';
		return {
			...base,
			receiptId: `${baseReceiptId}:refused`,
			state: 'refused',
			...(reason ? { reason } : {})
		};
	}
	if (status === 'done' || status === 'resolved') {
		const evidence = parseVerifiedEvidence(parseMaybeJson(state.comment_evidence), {
			taskId: base.taskId,
			projectId: base.projectId,
			commentId: base.commentId,
			revision: base.revision
		});
		if (evidence) {
			return {
				...base,
				receiptId: `${baseReceiptId}:updated:${evidence.version}`,
				state: 'updated',
				version: evidence.version,
				evidence
			};
		}
		return { ...base, receiptId: `${baseReceiptId}:answered`, state: 'answered' };
	}
	return { ...base, receiptId: baseReceiptId, state: 'queued' };
}

function readItemState(sql: SqlStorage, taskId: string): Record<string, unknown> {
	const item = sql
		.exec<{ state: string }>('SELECT state FROM items WHERE id = ?', taskId)
		.toArray()[0];
	if (!item) return {};
	const parsed = parseMaybeJson(item.state);
	return isPlainRecord(parsed) ? parsed : {};
}

function parseMaybeJson(value: unknown): unknown {
	if (typeof value !== 'string') return value;
	try {
		return JSON.parse(value);
	} catch {
		return undefined;
	}
}
