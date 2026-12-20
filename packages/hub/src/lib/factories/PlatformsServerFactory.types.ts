/** Supported Harness platform IDs matching the published prototype contract. */
export type PlatformId = 'ios' | 'macos' | 'web' | 'worker' | 'cli' | 'android';

/** Error codes declared by the PlatformsServerFactory contract. */
export type PlatformsServerErrorCode = 'PROJECT_NOT_FOUND' | 'PROJECT_COMMIT_MISMATCH';

/** Public adapter metadata verified against repository source code. */
export interface PlatformAdapterRecord {
	readonly id: string;
	readonly name: string;
	readonly description: string;
	readonly path: string;
}

/** Public platform entry returned by GET /api/projects/[project]/platforms. */
export interface PlatformRecord {
	readonly id: PlatformId;
	readonly name: string;
	readonly description: string;
	readonly technology: string;
	readonly path: string;
	readonly status: string;
	readonly version: string | null;
	readonly build: string | null;
	readonly recordedAt: string | null;
	readonly adapters: readonly PlatformAdapterRecord[];
}

/** Response payload for GET /api/projects/[project]/platforms. */
export interface PlatformsListResponse {
	readonly projectId: string;
	readonly revision: string;
	readonly platforms: readonly PlatformRecord[];
}

/** Response payload for GET /api/projects/[project]/platforms/[platform]. */
export interface PlatformDetailResponse {
	readonly projectId: string;
	readonly revision: string;
	readonly platform: PlatformRecord;
}

/** Static code evidence describing a platform and its verified adapters. */
export interface PlatformCodeEvidence {
	readonly id: PlatformId;
	readonly name: string;
	readonly description: string;
	readonly technology: string;
	readonly path: string;
	readonly configured: boolean;
	readonly adapters: readonly PlatformAdapterRecord[];
}

/** Release, deploy, or app-store observation for one platform. */
export interface PlatformReleaseRecord {
	readonly platform: PlatformId;
	readonly version?: string | null;
	readonly build?: string | null;
	readonly recordedAt?: string | null;
	readonly status?: string | null;
	readonly appStoreUnavailable?: boolean;
}

/** Minimal authorized release input extracted from AppsProjectRecord. */
export interface PlatformReleaseSource {
	readonly environments?: readonly {
		readonly environment: string;
		readonly version: string;
		readonly health: string;
		readonly live?: boolean;
	}[];
	readonly builds?: readonly {
		readonly version: string;
		readonly commit: string;
		readonly builtAt: string;
	}[];
}

/** Input to project verified platform records for an authorized owner project. */
export interface PlatformsQueryInput {
	readonly projectId: string;
	readonly revision: string;
	readonly expectedCommit?: string | null;
	readonly releaseSource?: PlatformReleaseSource | null;
	readonly releases?: readonly PlatformReleaseRecord[];
}

export type PlatformsServerResult<T> =
	| { readonly ok: true; readonly data: T }
	| { readonly ok: false; readonly code: PlatformsServerErrorCode; readonly message: string };
