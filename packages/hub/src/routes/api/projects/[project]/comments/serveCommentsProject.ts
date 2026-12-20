import type {
	CommentProjectAgentRecord,
	CommentProjectRecord
} from '../../../../../lib/factories/CommentsServerFactory.types';
import { resolveOwnerProject } from '../ownerProjectScope';
import type {
	CommentProjectBuildOptions,
	EnsureOwnerCommentsOptions,
	ResolveOwnerProjectContext,
	TrustedOwnerProject
} from '../ownerProjectScope.types';
import type {
	CommentsBucket,
	CommentsRouteStore,
	StoredCommentsDocument
} from './serveComments.types';
import {
	commentsObjectKey,
	CommentsStoreConflictError,
	createOwnerCommentsStore
} from './serveCommentsStore';

const MAX_SYNC_ATTEMPTS = 3;
const MAX_DOC_BYTES = 1024 * 1024;
const TRACKER_OWNER_AGENT_ID = 'tracker-owner';
const encoder = new TextEncoder();

const isRecordMap = (value: unknown): boolean =>
	value !== null && typeof value === 'object' && !Array.isArray(value);

const sameProject = (a: CommentProjectRecord, b: CommentProjectRecord): boolean =>
	JSON.stringify(a) === JSON.stringify(b);

function defaultAgents(
	projectId: string,
	hasRelayGateway?: boolean
): readonly CommentProjectAgentRecord[] {
	return hasRelayGateway ? [{ id: TRACKER_OWNER_AGENT_ID, projectId, available: true }] : [];
}

/** Builds an owner-only CommentProjectRecord bound to the trusted project revision and hosts. */
export function buildOwnerCommentsProject(
	options: CommentProjectBuildOptions
): CommentProjectRecord {
	const { trusted, existing, hasRelayGateway } = options;
	const agents = existing?.agents?.length
		? existing.agents
		: defaultAgents(trusted.projectId, hasRelayGateway);
	return {
		id: trusted.projectId,
		ownerId: trusted.ownerId,
		memberIds: [],
		allowedHosts: [...trusted.allowedHosts],
		revision: trusted.revision,
		agents,
		...(existing?.agentResolveForbidden !== undefined
			? { agentResolveForbidden: existing.agentResolveForbidden }
			: {})
	};
}

const isValidCommentsDoc = (parsed: Partial<StoredCommentsDocument>, projectId: string): boolean =>
	parsed.schemaVersion === 1 &&
	parsed.project?.id === projectId &&
	Array.isArray(parsed.comments) &&
	isRecordMap(parsed.bundles) &&
	(parsed.receipts === undefined || isRecordMap(parsed.receipts));

function parseExistingDoc(raw: string, projectId: string): StoredCommentsDocument {
	if (encoder.encode(raw).byteLength > MAX_DOC_BYTES) {
		throw new CommentsStoreConflictError('Comments store exceeded maximum document size.');
	}
	try {
		const parsed = JSON.parse(raw) as Partial<StoredCommentsDocument>;
		if (!isValidCommentsDoc(parsed, projectId)) {
			throw new CommentsStoreConflictError('Existing comments record is invalid.');
		}
		return { ...parsed, receipts: parsed.receipts ?? {} } as StoredCommentsDocument;
	} catch (error) {
		if (error instanceof CommentsStoreConflictError) throw error;
		throw new CommentsStoreConflictError('Existing comments record is invalid.');
	}
}

async function writeDoc(
	bucket: CommentsBucket,
	key: string,
	doc: StoredCommentsDocument,
	onlyIf: { etagMatches?: string; etagDoesNotMatch?: string }
): Promise<boolean> {
	const payload = JSON.stringify(doc);
	if (encoder.encode(payload).byteLength > MAX_DOC_BYTES) {
		throw new CommentsStoreConflictError('Comments store exceeded maximum document size.');
	}
	return (
		(await bucket.put(key, payload, {
			httpMetadata: { contentType: 'application/json' },
			onlyIf
		})) !== null
	);
}

/** Seeds or reconciles owner comments project metadata while preserving comments and receipts. */
export async function ensureOwnerCommentsProject(
	bucket: CommentsBucket,
	trusted: TrustedOwnerProject,
	options: EnsureOwnerCommentsOptions = {}
): Promise<CommentProjectRecord> {
	const key = await commentsObjectKey(trusted.ownerId, trusted.projectId);
	for (let attempt = 0; attempt < MAX_SYNC_ATTEMPTS; attempt++) {
		const stored = await bucket.get(key);
		if (!stored) {
			const project = buildOwnerCommentsProject({
				trusted,
				hasRelayGateway: options.hasRelayGateway
			});
			const fresh: StoredCommentsDocument = {
				schemaVersion: 1,
				project,
				comments: [],
				bundles: {},
				receipts: {}
			};
			if (await writeDoc(bucket, key, fresh, { etagDoesNotMatch: '*' })) return project;
			continue;
		}
		const doc = parseExistingDoc(await stored.text(), trusted.projectId);
		if (doc.project.ownerId !== trusted.ownerId) {
			throw new CommentsStoreConflictError('Comments record owner mismatch.');
		}
		const nextProject = buildOwnerCommentsProject({
			trusted,
			existing: doc.project,
			hasRelayGateway: options.hasRelayGateway
		});
		if (sameProject(doc.project, nextProject)) return doc.project;
		if (await writeDoc(bucket, key, { ...doc, project: nextProject }, { etagMatches: stored.etag }))
			return nextProject;
	}
	throw new CommentsStoreConflictError('Concurrent comments project sync detected.');
}

/** Creates an owner CommentsRouteStore provisioned from trusted Apps, deployed Hub, or prototype data. */
export function createProvisionedOwnerCommentsStore(
	ctx: ResolveOwnerProjectContext,
	options: EnsureOwnerCommentsOptions = {}
): CommentsRouteStore {
	return createOwnerCommentsStore(ctx.bucket, ctx.ownerId, async (projectId) => {
		const trusted = await resolveOwnerProject(projectId, ctx);
		return trusted ? ensureOwnerCommentsProject(ctx.bucket, trusted, options) : null;
	});
}
