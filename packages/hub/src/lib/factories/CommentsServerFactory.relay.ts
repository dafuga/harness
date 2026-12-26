import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import { z } from 'zod';
import type {
	CommentProgressStage,
	CommentsRelayOutcome,
	CommentTaskReceipt,
	CommentTaskRelayPayload,
	CommentVersionEvidence,
	ExpectedCommentReceipt
} from './CommentsServerFactory.relay.types';
import type { CommentTaskBundle, StoredCommentRecord } from './CommentsServerFactory.types';

/** Fixed owner-authenticated Tracker hub route for comment task intake and receipt readback. */
export const COMMENT_TASKS_OWNER_PATH = '/sync/owner/comment-tasks';

const TASK_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{3,95}$/;
const KEY_RE = /^[A-Za-z0-9._:-]{8,128}$/;
const VERSION_RE = /^[A-Za-z0-9][A-Za-z0-9._:+-]{0,63}$/;
const REF_RE = /^[A-Za-z0-9][A-Za-z0-9._:/+-]{1,127}$/;

const confirmVersion = confirmReceipt({ outcomes: ['verified'] });
const evidenceSchema = z.strictObject({
	kind: z.enum(['commit', 'build', 'release', 'run', 'prototype']),
	ref: z.string().regex(REF_RE),
	verifiedAt: z.string().datetime(),
	verified: z.boolean(),
	version: z.string().regex(VERSION_RE),
	taskId: z.string().regex(TASK_ID_RE),
	projectId: z.string().min(1).max(120),
	commentId: z.string().min(1).max(120),
	revision: z.string().min(1).max(64)
});

const verifiedEvidence = evidenceSchema.extend({ verified: z.literal(true) });
const receiptSchema = z.strictObject({
	receiptId: z.string().trim().min(1).max(128),
	taskId: z.string().regex(TASK_ID_RE),
	idempotencyKey: z.string().regex(KEY_RE),
	projectId: z.string().min(1).max(120),
	commentId: z.string().min(1).max(120),
	revision: z.string().min(1).max(64),
	state: z.enum(['queued', 'working', 'updated', 'answered', 'refused', 'unconfirmed']),
	replayed: z.boolean(),
	recordedAt: z.string().datetime(),
	compareVersion: z.string().trim().min(1).max(80).optional(),
	version: z.string().regex(VERSION_RE).optional(),
	evidence: evidenceSchema.optional(),
	reason: z.string().trim().max(240).optional()
});

/** Builds a typed failure outcome for signed Tracker relay operations. */
export const failRelay = (
	code: Exclude<CommentsRelayOutcome, { ok: true }>['code'],
	message: string,
	status: number
): CommentsRelayOutcome => ({ ok: false, code, message, status });

/** Strips control characters and caps length so comment text is treated strictly as plain data. */
export function sanitizeCommentText(raw: string, maxLen: number): string {
	return [...raw]
		.map((ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch))
		.join('')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, maxLen);
}

/** Builds a strict allowlist relay payload with no arbitrary commands, models or overrides. */
export function buildCommentTaskRelayPayload(
	comment: StoredCommentRecord,
	bundle: CommentTaskBundle,
	compareVersion?: string
): CommentTaskRelayPayload {
	const summary = sanitizeCommentText(comment.body, 4000);
	const title = sanitizeCommentText(comment.title?.trim() || summary, 160);
	const cleanedCompare = compareVersion ? sanitizeCommentText(compareVersion, 80) : '';
	return {
		kind: 'comment-task-intent',
		idempotencyKey: bundle.idempotencyKey,
		projectId: comment.projectId,
		commentId: comment.id,
		partId: comment.partId,
		pageId: comment.pageId,
		versionId: comment.versionId,
		revision: comment.revision,
		requesterId: bundle.taskIntents[0]?.requesterId ?? comment.authorId,
		agentId: bundle.agentId,
		title,
		summary,
		...(cleanedCompare ? { compareVersion: cleanedCompare } : {})
	};
}

/** Validates that version evidence is verified and bound to the exact task, scope and version. */
export function verifyCommentVersionEvidence(
	raw: unknown,
	expected: {
		projectId: string;
		commentId: string;
		revision: string;
		taskId?: string;
		version: string;
	}
): { ok: true; data: CommentVersionEvidence } | { ok: false; message: string } {
	let message = 'Verified evidence is required for a version update.';
	const result = confirmVersion(raw, {
		parse: (value) => verifiedEvidence.safeParse(value).data,
		match: (ev) => {
			message = 'Verified evidence does not match the comment task scope.';
			return ev.projectId === expected.projectId &&
				ev.commentId === expected.commentId &&
				ev.revision === expected.revision &&
				ev.version === expected.version &&
				(expected.taskId === undefined || ev.taskId === expected.taskId)
				? 'verified'
				: undefined;
		}
	});
	return result.confirmed ? { ok: true, data: result.receipt } : { ok: false, message };
}

function receiptMatchesExpected(
	receipt: z.infer<typeof receiptSchema>,
	expected: ExpectedCommentReceipt
): boolean {
	return (
		receipt.idempotencyKey === expected.idempotencyKey &&
		receipt.projectId === expected.projectId &&
		receipt.commentId === expected.commentId &&
		receipt.revision === expected.revision &&
		(expected.taskId === undefined || receipt.taskId === expected.taskId)
	);
}

/** Validates a Tracker task receipt and refuses unverified version claims. */
export function verifyCommentTaskReceipt(
	raw: unknown,
	expected: ExpectedCommentReceipt
): CommentsRelayOutcome {
	const parsed = receiptSchema.safeParse(raw);
	if (!parsed.success) {
		return failRelay('RECEIPT_INVALID', 'Tracker receipt payload is invalid.', 502);
	}
	const receipt = parsed.data;
	if (!receiptMatchesExpected(receipt, expected)) {
		return failRelay('RECEIPT_INVALID', 'Tracker receipt does not match the scoped comment.', 502);
	}
	if (receipt.version === undefined && receipt.evidence === undefined) {
		return { ok: true, receipt: receipt as CommentTaskReceipt };
	}
	const targetVersion = receipt.version ?? receipt.evidence?.version ?? '';
	const checked = verifyCommentVersionEvidence(receipt.evidence, {
		...expected,
		taskId: receipt.taskId,
		version: targetVersion
	});
	if (!checked.ok) return failRelay('EVIDENCE_REQUIRED', checked.message, 502);
	return { ok: true, receipt: { ...receipt, version: targetVersion, evidence: checked.data } };
}

/** Maps verified comment status and evidence onto the canonical Compare step list. */
export function deriveProgressStage(
	comment: Pick<StoredCommentRecord, 'status' | 'updatedVersion' | 'verifiedEvidence'>,
	receipt?: CommentTaskReceipt
): CommentProgressStage | undefined {
	if (comment.status === 'resolved') return 'shown-in-compare';
	if (comment.updatedVersion && comment.verifiedEvidence?.verified === true) {
		return 'version-ready';
	}
	if (comment.status === 'working' || receipt?.state === 'working') return 'working';
	if (receipt) return 'sent';
	return undefined;
}

export {
	commentsGateway,
	dispatchCommentTaskRelay,
	readCommentTaskRelay,
	signedCommentsFetch
} from './CommentsServerFactory.relayClient';
