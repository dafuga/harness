import type { ReviewMessage } from './prototypeReview.types';

/** One stored comment row as projected for display. */
export interface CommentDisplayRow {
	readonly id: string;
	readonly authorId: string;
	readonly body: string;
	readonly createdAt: string;
}

/** One stored reply row as projected for display. */
export interface CommentDisplayReply extends CommentDisplayRow {
	readonly commentId: string;
}

type MessageRow = { id: string; authorId: string; createdAt: string };

const toMsg = (
	row: MessageRow,
	threadId: string,
	text: string,
	authorLabel: string
): ReviewMessage => ({ id: row.id, threadId, authorName: authorLabel, text, at: row.createdAt });

/** @pure Project comment threads and replies into ReviewMessages labelled with the signed-in owner, never a raw account id. */
export function toReviewMessages(
	threads: readonly { readonly id: string; readonly text: string }[],
	comments: readonly CommentDisplayRow[],
	replies: readonly CommentDisplayReply[],
	viewerName: string | undefined
): ReviewMessage[] {
	// Owner-gated route: every stored author is the signed-in owner, whose account id must never render.
	const authorLabel = viewerName?.trim() || 'You';
	const byId = new Map(comments.map((c) => [c.id, c]));
	const repliesBy = new Map<string, CommentDisplayReply[]>();
	replies.forEach((r) => repliesBy.set(r.commentId, [...(repliesBy.get(r.commentId) ?? []), r]));
	return threads.flatMap((t) => {
		const root = byId.get(t.id);
		if (!root) return [];
		const threadReplies = (repliesBy.get(root.id) ?? []).map((r) =>
			toMsg(r, root.id, r.body, authorLabel)
		);
		return [toMsg(root, root.id, t.text, authorLabel), ...threadReplies];
	});
}
