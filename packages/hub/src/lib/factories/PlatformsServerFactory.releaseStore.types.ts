import type { Reservation } from '../../../../factory-runtime/src/workflows/factory-line/modules/applyChangeOnce.types';
import type { PlatformId, PlatformReleaseRecord } from './PlatformsServerFactory.types';

/** Validated payload accepted by POST /api/projects/[project]/platforms/[platform]/release. */
export interface PlatformReleaseInput {
	readonly version?: string | null;
	readonly build?: string | null;
	readonly recordedAt: string;
	readonly status?: string | null;
	readonly appStoreUnavailable?: boolean;
	readonly idempotencyKey?: string;
}

/** Authoritative release record stored in the owner-isolated apps-server R2 namespace. */
export interface StoredPlatformRelease {
	readonly ownerId: string;
	readonly projectId: string;
	readonly platform: PlatformId;
	readonly version: string | null;
	readonly build: string | null;
	readonly recordedAt: string;
	readonly status: string | null;
	readonly appStoreUnavailable?: boolean;
	readonly idempotencyKey?: string;
}

/** Outcome of recording one platform release into the owner-isolated store. */
export type RecordPlatformReleaseResult =
	| {
			readonly ok: true;
			readonly record: StoredPlatformRelease;
			readonly applied: boolean;
			readonly replayed: boolean;
	  }
	| {
			readonly ok: false;
			readonly code: 'idempotency-conflict';
			readonly existing: StoredPlatformRelease;
	  };

/** Owner-scoped storage for per-platform release records. It decides nothing. */
export interface PlatformReleasesStore {
	getRelease(projectId: string, platform: PlatformId): Promise<StoredPlatformRelease | null>;
	listReleases(projectId: string): Promise<readonly PlatformReleaseRecord[]>;
	/** The record a report would be stored as, for this store's owner. */
	draftRelease(input: {
		projectId: string;
		platform: PlatformId;
		release: PlatformReleaseInput;
	}): StoredPlatformRelease;
	/** The stored record with the version a write has to be made against. */
	readRelease(
		projectId: string,
		platform: PlatformId
	): Promise<{ record: StoredPlatformRelease | null; etag: string | null }>;
	/** Writes only if the stored version is still the one read. */
	putRelease(record: StoredPlatformRelease, etag: string | null): Promise<Reservation>;
}
