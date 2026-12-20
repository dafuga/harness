import type { CommentTaskReceipt } from '../../../../../lib/factories/CommentsServerFactory.relay.types';
import type {
	CommentProjectRecord,
	CommentTaskBundle,
	StoredCommentRecord
} from '../../../../../lib/factories/CommentsServerFactory.types';
import type {
	CommentsBucket,
	CommentsRouteStore,
	StoredCommentsDocument
} from './serveComments.types';

const NAMESPACE = 'comments/v1/';
const MAX_DOCUMENT_BYTES = 1024 * 1024;
const MAX_ITEMS = 500;
const encoder = new TextEncoder();

/** Raised when an owner-scoped comments write loses an optimistic concurrency check or exceeds limits. */
export class CommentsStoreConflictError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'CommentsStoreConflictError';
	}
}

async function sha256Hex(value: string): Promise<string> {
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
	return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Private R2 object key digesting both ownerId and projectId so raw IDs never appear in storage keys. */
export async function commentsObjectKey(ownerId: string, projectId: string): Promise<string> {
	const owner = ownerId.trim();
	const project = projectId.trim();
	if (!owner || !project) throw new Error('Owner and project identity are required.');
	const [ownerHash, projectHash] = await Promise.all([sha256Hex(owner), sha256Hex(project)]);
	return `${NAMESPACE}${ownerHash}/${projectHash}.json`;
}

const isRecordMap = (value: unknown): boolean =>
	value !== null && typeof value === 'object' && !Array.isArray(value);

const isValidDocument = (
	parsed: Partial<StoredCommentsDocument>,
	expectedProjectId: string
): boolean =>
	parsed.schemaVersion === 1 &&
	parsed.project?.id === expectedProjectId &&
	Array.isArray(parsed.comments) &&
	isRecordMap(parsed.bundles) &&
	(parsed.receipts === undefined || isRecordMap(parsed.receipts));

function parseDocument(raw: string, expectedProjectId: string): StoredCommentsDocument | null {
	if (encoder.encode(raw).byteLength > MAX_DOCUMENT_BYTES) return null;
	try {
		const parsed = JSON.parse(raw) as Partial<StoredCommentsDocument>;
		return isValidDocument(parsed, expectedProjectId)
			? ({ ...parsed, receipts: parsed.receipts ?? {} } as StoredCommentsDocument)
			: null;
	} catch {
		return null;
	}
}

async function readDocument(
	bucket: CommentsBucket,
	ownerId: string,
	projectId: string
): Promise<{ doc: StoredCommentsDocument; etag?: string } | null> {
	const key = await commentsObjectKey(ownerId, projectId);
	const object = await bucket.get(key);
	if (!object) return null;
	const doc = parseDocument(await object.text(), projectId);
	return doc ? { doc, etag: object.etag } : null;
}

async function writeDocument(
	bucket: CommentsBucket,
	key: string,
	doc: StoredCommentsDocument,
	etag?: string
): Promise<void> {
	const payload = JSON.stringify(doc);
	if (encoder.encode(payload).byteLength > MAX_DOCUMENT_BYTES) {
		throw new CommentsStoreConflictError('Comments store exceeded maximum document size.');
	}
	const options = {
		httpMetadata: { contentType: 'application/json' },
		...(etag ? { onlyIf: { etagMatches: etag } } : {})
	};
	const written = await bucket.put(key, payload, options);
	if (written === null) {
		throw new CommentsStoreConflictError('Concurrent comments update detected.');
	}
}

async function mutateDocument(
	bucket: CommentsBucket,
	ownerId: string,
	projectId: string,
	update: (doc: StoredCommentsDocument) => StoredCommentsDocument
): Promise<void> {
	const key = await commentsObjectKey(ownerId, projectId);
	const current = await readDocument(bucket, ownerId, projectId);
	if (!current) throw new CommentsStoreConflictError('Project comments record not found.');
	await writeDocument(bucket, key, update(current.doc), current.etag);
}

function upsertComment(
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

function upsertBundle(
	doc: StoredCommentsDocument,
	bundle: CommentTaskBundle
): StoredCommentsDocument {
	const hasKey = Object.hasOwn(doc.bundles, bundle.idempotencyKey);
	if (!hasKey && Object.keys(doc.bundles).length >= MAX_ITEMS) {
		throw new CommentsStoreConflictError('Maximum intent bundle limit reached.');
	}
	return { ...doc, bundles: { ...doc.bundles, [bundle.idempotencyKey]: bundle } };
}

function upsertReceipt(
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

/** Seeds an owner-scoped project comments record without overwriting an existing one. */
export async function seedOwnerCommentsProject(
	bucket: CommentsBucket,
	ownerId: string,
	project: CommentProjectRecord
): Promise<boolean> {
	if (project.ownerId !== ownerId.trim()) return false;
	const key = await commentsObjectKey(ownerId, project.id);
	const doc: StoredCommentsDocument = {
		schemaVersion: 1,
		project,
		comments: [],
		bundles: {},
		receipts: {}
	};
	const result = await bucket.put(key, JSON.stringify(doc), {
		httpMetadata: { contentType: 'application/json' },
		onlyIf: { etagDoesNotMatch: '*' }
	});
	return result !== null;
}

/** Creates an owner-scoped R2-backed CommentsRouteStore storing comments and typed-only intents. */
export function createOwnerCommentsStore(
	bucket: CommentsBucket,
	ownerId: string,
	resolveProject?: (projectId: string) => Promise<CommentProjectRecord | null>
): CommentsRouteStore {
	let lastProjectId: string | null = null;
	const owner = ownerId.trim();
	const requireProjectId = (fallback?: string) => {
		const id = fallback?.trim() || lastProjectId;
		if (!id) throw new CommentsStoreConflictError('Missing scoped project identifier.');
		return id;
	};
	return {
		async getProject(projectId) {
			const project = resolveProject
				? await resolveProject(projectId)
				: (await readDocument(bucket, ownerId, projectId))?.doc.project;
			if (!project || project.ownerId !== owner) return null;
			lastProjectId = project.id;
			return project;
		},
		async listComments(projectId) {
			const record = await readDocument(bucket, ownerId, projectId);
			if (!record || record.doc.project.ownerId !== ownerId.trim()) return [];
			return record.doc.comments;
		},
		async getBundle(key) {
			if (!lastProjectId) return null;
			const record = await readDocument(bucket, ownerId, lastProjectId);
			return record?.doc.bundles[key] ?? null;
		},
		async getReceipt(key) {
			if (!lastProjectId) return null;
			const record = await readDocument(bucket, ownerId, lastProjectId);
			return record?.doc.receipts?.[key] ?? null;
		},
		saveBundle: (bundle) =>
			mutateDocument(bucket, ownerId, requireProjectId(bundle.projectId), (doc) =>
				upsertBundle(doc, bundle)
			),
		saveReceipt: (receipt) =>
			mutateDocument(bucket, ownerId, requireProjectId(receipt.projectId), (doc) =>
				upsertReceipt(doc, receipt)
			),
		saveComment: (comment) =>
			mutateDocument(bucket, ownerId, requireProjectId(comment.projectId), (doc) =>
				upsertComment(doc, comment)
			)
	};
}
