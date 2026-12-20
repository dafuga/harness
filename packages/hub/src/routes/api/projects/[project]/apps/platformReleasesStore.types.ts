import type {
	PlatformId,
	PlatformReleaseRecord
} from '../../../../../lib/factories/PlatformsServerFactory.types';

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

/** Owner-scoped storage adapter for per-platform release records (latest recordedAt wins). */
export interface PlatformReleasesStore {
	getRelease(projectId: string, platform: PlatformId): Promise<StoredPlatformRelease | null>;
	listReleases(projectId: string): Promise<readonly PlatformReleaseRecord[]>;
	recordRelease(input: {
		projectId: string;
		platform: PlatformId;
		release: PlatformReleaseInput;
	}): Promise<RecordPlatformReleaseResult>;
}
