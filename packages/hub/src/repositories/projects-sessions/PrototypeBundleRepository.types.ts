import type { RequestSessionService } from '../../lib/verification-evidence/server/auth/request-session-service/RequestSessionService';

/** The R2 operations prototype bundle storage requires (the Hub's CACHE binding). */
export type PrototypeBucket = Pick<R2Bucket, 'get' | 'put'> & Partial<Pick<R2Bucket, 'list'>>;

export interface PrototypeProjectSummary {
	project: string;
	name: string;
	revision: string;
}

export interface PrototypeComment {
	id: string;
	threadId: string;
	revision: string;
	text: string;
	at: string;
}

export interface StoredPrototypeComment extends PrototypeComment {
	requestId: string;
	actorId: string;
}

export interface PrototypeBundleView {
	project: string;
	name: string;
	revision: string;
	html: string;
	messages: PrototypeComment[];
}

export interface PrototypeRevisionEntry {
	revision: string;
	name: string;
	importedAt: string | null;
	bytes?: number;
	latest: boolean;
	commentCount: number;
}

export interface PrototypeRevisionHistory {
	project: string;
	name: string;
	latestRevision: string;
	revisions: PrototypeRevisionEntry[];
}

export interface PrototypeRevisionView extends PrototypeBundleView {
	latestRevision: string;
	latest: boolean;
}

export interface PrototypeImportInput {
	project: string;
	name: string;
	html: string;
	previous: string | null;
	sha256: string;
}

export interface PrototypeCommentInput {
	project: string;
	revision: string;
	text: string;
	requestId: string;
	threadId?: string;
}

export interface PrototypeCurrentManifest extends PrototypeProjectSummary {
	updatedAt: string;
}

export interface PrototypeRevisionMetadata extends PrototypeProjectSummary {
	bytes: number;
	sha256: string;
	importedAt: string;
}

export interface StoredPrototypeHistoryEntry {
	revision: string;
	name: string;
	importedAt: string;
	bytes?: number;
}

export interface StoredPrototypeHistory {
	revisions: StoredPrototypeHistoryEntry[];
}

export interface PrototypeBundleRepositoryOptions {
	bucket: PrototypeBucket;
	ownerId: string;
	now: () => number;
}

export interface PrototypeImportsDeps {
	ownerId: string | undefined;
	sessions: Pick<RequestSessionService, 'resolve'> | null;
	bucket: PrototypeBucket | undefined;
	now: () => number;
}

export interface VersionedJson<T> {
	value: T;
	etag: string;
}

export interface StoredPrototypeIndex {
	projects: PrototypeCurrentManifest[];
}

export interface StoredPrototypeComments {
	messages: StoredPrototypeComment[];
}

export interface VerifiedPrototypeSession {
	actor: { id: string };
	kind: string;
	resource: string;
}

export interface HistoryScope {
	bucket: PrototypeBucket;
	root: string;
	project: string;
}
