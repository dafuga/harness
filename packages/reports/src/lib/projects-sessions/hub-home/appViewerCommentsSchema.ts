import { z } from 'zod';
import { projectCommentsView } from '../../../../../hub/src/lib/factories/CommentsFactory';
import type { ReviewMessage } from './prototypeReview.types';
import type {
	AppCommentsLoadOptions,
	AppCommentWriteReceipt,
	ResolvedCommentScope,
	VerifiedCommentTarget
} from './appViewerAdapter.types';
const str = z.string().min(1);
const SCOPE_FIELDS = { projectId: str, partId: str, pageId: str, versionId: str, revision: str };
const STATUS_SCHEMA = z.enum(['waiting', 'working', 'updated', 'answered', 'resolved']);
const REPLY_SCHEMA = z.object({
	id: str,
	commentId: str,
	projectId: str,
	versionId: str,
	authorId: str,
	body: z.string(),
	visible: z.boolean(),
	createdAt: z.string()
});
const COMMENT_SCHEMA = z.object({
	id: str,
	...SCOPE_FIELDS,
	authorId: str,
	title: z.string().optional(),
	body: z.string(),
	status: STATUS_SCHEMA,
	visible: z.boolean(),
	createdAt: z.string(),
	replies: z.array(REPLY_SCHEMA).optional()
});
const TASK_INTENT_SCHEMA = z.object({ id: str, commentId: str, ...SCOPE_FIELDS });
export const LIST_COMMENTS_SCHEMA = z.object({
	comments: z.array(COMMENT_SCHEMA),
	replies: z.array(REPLY_SCHEMA)
});
const CREATE_RECEIPT_SCHEMA = z.object({
	receipt: z.unknown().optional(),
	comment: COMMENT_SCHEMA,
	bundle: z.object({
		idempotencyKey: str,
		projectId: str,
		revision: str,
		commentIds: z.array(z.string()),
		replayed: z.boolean(),
		typedIntentOnly: z.literal(true),
		liveCall: z.literal(false),
		taskIntents: z.array(TASK_INTENT_SCHEMA)
	})
});
const REPLY_RECEIPT_SCHEMA = z.object({
	comment: COMMENT_SCHEMA,
	status: z.object({ commentId: str, revision: str }),
	replayed: z.boolean()
});
const toMsg = (
	row: { id: string; authorId: string; createdAt: string },
	threadId: string,
	text: string
): ReviewMessage => ({ id: row.id, threadId, authorName: row.authorId, text, at: row.createdAt });
function rowsMatchScope(
	data: z.infer<typeof LIST_COMMENTS_SCHEMA>,
	scope: ResolvedCommentScope
): boolean {
	const bad = (row: { projectId: string; versionId: string }) =>
		row.projectId !== scope.projectId || row.versionId !== scope.versionId;
	return !data.comments.some(bad) && !data.replies.some(bad);
}
/** Projects verified server comment rows and replies via CommentsFactory into ReviewMessages. */
export function projectAppCommentMessages(
	data: z.infer<typeof LIST_COMMENTS_SCHEMA>,
	scope: ResolvedCommentScope,
	options: AppCommentsLoadOptions
): { messages: ReviewMessage[]; openCount: number; openByPart: Map<string, number> } | null {
	if (!rowsMatchScope(data, scope)) return null;
	const env = options.environment;
	const pageId = options.pageId?.trim() || 'app';
	const appVersion = env.version.trim() || 'unversioned';
	const view = projectCommentsView({
		pickedPart: { id: options.partId?.trim() || pageId, pageId, revision: scope.revision },
		target: { environment: env.id, appVersion, revision: scope.revision },
		scope: {
			projectId: scope.projectId,
			authorized: true,
			host: scope.host,
			allowedHosts: scope.hosts,
			expectedRevision: scope.revision
		},
		comments: data.comments.map((c) => ({ ...c, text: c.body }))
	});
	const byId = new Map(data.comments.map((c) => [c.id, c]));
	const repliesBy = new Map<string, z.infer<typeof REPLY_SCHEMA>[]>();
	for (const r of data.replies)
		repliesBy.set(r.commentId, [...(repliesBy.get(r.commentId) ?? []), r]);
	const messages = view.commentThreads.flatMap((t) => {
		const root = byId.get(t.id);
		if (!root) return [];
		const replies = (repliesBy.get(root.id) ?? []).map((r) => toMsg(r, root.id, r.body));
		return [toMsg(root, root.id, t.text), ...replies];
	});
	const openByPart = new Map<string, number>();
	const open = data.comments.filter(
		(c) =>
			c.visible &&
			c.status !== 'resolved' &&
			(!options.pageId || c.pageId === options.pageId) &&
			(!options.partId || c.partId === options.partId)
	);
	for (const row of open) openByPart.set(row.partId, (openByPart.get(row.partId) ?? 0) + 1);
	return { messages, openCount: open.length, openByPart };
}

function matchesScope(
	row: { projectId: string; partId: string; pageId: string; versionId: string; revision: string },
	t: VerifiedCommentTarget
): boolean {
	return (
		row.projectId === t.scope.projectId &&
		row.partId === t.partId &&
		row.pageId === t.pageId &&
		row.versionId === t.scope.versionId &&
		row.revision === t.scope.revision
	);
}

/** Verifies the create-comment response and its typed-only task intent receipt. */
export function verifyCreateCommentReceipt(
	json: unknown,
	target: VerifiedCommentTarget,
	compareVersion?: string,
	sendToSession = false
): AppCommentWriteReceipt {
	const { comment, bundle, receipt } = CREATE_RECEIPT_SCHEMA.parse(json);
	const intent = bundle.taskIntents.find(
		(i) => i.commentId === target.key && matchesScope(i, target)
	);
	const commentOk =
		comment.id === target.key &&
		comment.body.trim() === target.text &&
		matchesScope(comment, target);
	const bundleOk =
		bundle.idempotencyKey === target.key &&
		bundle.projectId === target.scope.projectId &&
		bundle.revision === target.scope.revision &&
		bundle.commentIds.includes(target.key);
	verifyTrackerReceipt(receipt, target, compareVersion, sendToSession);
	if (!commentOk || !bundleOk || !intent) throw new Error('Comment receipt verification failed.');
	return {
		state: 'shared',
		kind: 'comment',
		commentId: target.key,
		threadId: target.key,
		projectId: target.scope.projectId,
		environmentId: target.env.id,
		versionId: target.scope.versionId,
		revision: target.scope.revision,
		partId: target.partId,
		pageId: target.pageId,
		idempotencyKey: target.key,
		taskIntentId: intent.id,
		replayed: bundle.replayed
	};
}

/** Verifies the reply response matches the thread, project, version, revision and body. */
export function verifyReplyCommentReceipt(
	json: unknown,
	target: VerifiedCommentTarget
): AppCommentWriteReceipt {
	const { comment, status, replayed } = REPLY_RECEIPT_SCHEMA.parse(json);
	const reply = (comment.replies ?? []).find(
		(r) => r.id === `reply-${target.key}` && r.body.trim() === target.text
	);
	const scopeOk =
		comment.id === target.threadId &&
		comment.projectId === target.scope.projectId &&
		comment.versionId === target.scope.versionId &&
		status.revision === target.scope.revision;
	if (!reply || !scopeOk) throw new Error('Reply receipt verification failed.');
	return {
		state: 'shared',
		kind: 'reply',
		commentId: reply.id,
		threadId: target.threadId!,
		projectId: target.scope.projectId,
		environmentId: target.env.id,
		versionId: target.scope.versionId,
		revision: target.scope.revision,
		partId: comment.partId,
		pageId: comment.pageId,
		idempotencyKey: target.key,
		replayed
	};
}

function verifyTrackerReceipt(
	receipt: unknown,
	target: VerifiedCommentTarget,
	compareVersion?: string,
	sendToSession = false
) {
	if (compareVersion || sendToSession) {
		const accepted = z
			.object({
				receiptId: str,
				taskId: str,
				state: z.enum(['queued', 'working', 'updated', 'answered']),
				commentId: z.literal(target.key),
				idempotencyKey: z.literal(target.key),
				revision: z.literal(target.scope.revision),
				projectId: z.literal(target.scope.projectId),
				compareVersion: compareVersion ? z.literal(compareVersion) : z.undefined().optional()
			})
			.safeParse(receipt);
		if (!accepted.success) throw new Error('Tracker receipt verification failed.');
	}
}
