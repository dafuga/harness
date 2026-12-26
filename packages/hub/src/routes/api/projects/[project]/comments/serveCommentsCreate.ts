import { reserveChangeOnce } from '@dafuga01/factory-runtime/modules/applyChangeOnce';
import type { CommentTaskReceipt } from '../../../../../lib/factories/CommentsServerFactory.relay.types';
import type {
	CommentTaskBundle,
	StoredCommentRecord
} from '../../../../../lib/factories/CommentsServerFactory.types';
import type { StoredCommentsDocument } from './serveComments.types';

const MAX_ITEMS = 500;
const reserve = reserveChangeOnce({ journalPrefix: '' });

/** Raised when an owner-scoped comments write loses an optimistic concurrency check or exceeds limits. */
export class CommentsStoreConflictError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'CommentsStoreConflictError';
	}
}

export function upsertComment(
	doc: StoredCommentsDocument,
	comment: StoredCommentRecord
): StoredCommentsDocument {
	const index = doc.comments.findIndex((item) => item.id === comment.id);
	if (index < 0 && doc.comments.length >= MAX_ITEMS) {
		throw new CommentsStoreConflictError('Maximum comment limit reached.');
	}
	const comments =
		index < 0
			? [...doc.comments, comment]
			: doc.comments.map((item, i) => (i === index ? comment : item));
	return { ...doc, comments };
}

export function upsertBundle(
	doc: StoredCommentsDocument,
	bundle: CommentTaskBundle
): StoredCommentsDocument {
	const hasKey = Object.hasOwn(doc.bundles, bundle.idempotencyKey);
	if (!hasKey && Object.keys(doc.bundles).length >= MAX_ITEMS) {
		throw new CommentsStoreConflictError('Maximum intent bundle limit reached.');
	}
	return { ...doc, bundles: { ...doc.bundles, [bundle.idempotencyKey]: bundle } };
}

export function upsertReceipt(
	doc: StoredCommentsDocument,
	receipt: CommentTaskReceipt
): StoredCommentsDocument {
	const receipts = doc.receipts ?? {};
	const hasKey = Object.hasOwn(receipts, receipt.idempotencyKey);
	if (!hasKey && Object.keys(receipts).length >= MAX_ITEMS) {
		throw new CommentsStoreConflictError('Maximum receipt limit reached.');
	}
	return { ...doc, receipts: { ...receipts, [receipt.idempotencyKey]: receipt } };
}

function matches(saved: StoredCommentRecord, incoming: StoredCommentRecord) {
	return (
		saved.authorId === incoming.authorId &&
		saved.revision === incoming.revision &&
		saved.projectId === incoming.projectId &&
		saved.versionId === incoming.versionId &&
		saved.pageId === incoming.pageId &&
		saved.partId === incoming.partId &&
		saved.title === incoming.title &&
		saved.body === incoming.body
	);
}

/** Commit comment and intent in one conditional object write or return the original pair. */
export async function createCommentOnce(
	doc: StoredCommentsDocument,
	comment: StoredCommentRecord,
	bundle: CommentTaskBundle,
	write: (next: StoredCommentsDocument) => Promise<void>
) {
	if (
		doc.project.revision !== comment.revision ||
		bundle.revision !== comment.revision ||
		doc.project.id !== comment.projectId ||
		bundle.projectId !== comment.projectId ||
		bundle.commentIds.length !== 1 ||
		bundle.commentIds[0] !== comment.id
	) {
		throw new CommentsStoreConflictError('Comment scope changed.');
	}
	const existing = doc.comments.find((row) => row.id === comment.id);
	const result = await reserve(bundle.idempotencyKey, async (key) => {
		if (Object.hasOwn(doc.bundles, key)) return 'already there';
		if (
			bundle.replayed ||
			(existing &&
				(!matches(existing, comment) ||
					Object.values(doc.bundles).some((entry) => entry.commentIds.includes(comment.id))))
		) {
			throw new CommentsStoreConflictError('Comment already exists.');
		}
		await write(upsertBundle(existing ? doc : upsertComment(doc, comment), bundle));
		return 'new';
	});
	if (result === 'new') return { comment: existing ?? comment, bundle };
	const prior = doc.bundles[bundle.idempotencyKey];
	if (
		!existing ||
		!matches(existing, comment) ||
		prior.projectId !== comment.projectId ||
		prior.revision !== comment.revision ||
		prior.commentIds.length !== 1 ||
		prior.commentIds[0] !== comment.id
	) {
		throw new CommentsStoreConflictError('Idempotency key reused for different payload.');
	}
	return { comment: existing, bundle: { ...prior, replayed: true } };
}
