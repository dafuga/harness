/** Stable comparison target key matching the canonical prototype (e:, b:, p:). */
export type CompareKey = `e:${string}` | `b:${string}` | `p:${string}:${string}`;
export type CompareTargetKind = 'environment' | 'build' | 'prototype';
export type ComparePickerTab = 'env' | 'build' | 'proto';
export type CompareTone = 'ok' | 'warn' | 'bad' | 'muted';

/** Declared error codes from the approved CompareFactory contract. */
export type CompareFactoryErrorCode =
	| 'PAGE_NOT_IN_VERSION'
	| 'OLD_BUILD_UNAVAILABLE'
	| 'SAME_VERSION'
	| 'UNAUTHORIZED_ACCESS'
	| 'REVISION_CONFLICT'
	| 'INVALID_RESPONSE'
	| 'UNAVAILABLE';

export interface ComparePageRef {
	readonly name: string;
	readonly index: number;
	readonly id?: string;
	readonly path?: string;
	readonly isTimeline?: boolean;
}

export interface CompareEnvironmentInput {
	readonly id: string;
	readonly name?: string;
	readonly version: string;
	readonly health?: string;
	readonly live?: boolean;
	readonly asleep?: boolean;
	readonly soon?: boolean;
	readonly off?: boolean;
	readonly subtitle?: string;
	readonly pages?: readonly ComparePageInput[];
}

export interface CompareBuildInput {
	readonly version: string;
	readonly commit: string;
	readonly builtAt: string;
	readonly note: string;
	readonly openable: boolean;
	readonly unavailableReason?: string;
	readonly nearestOpenableVersion?: string;
	readonly environments?: readonly string[];
	readonly pages?: readonly ComparePageInput[];
}

export interface ComparePrototypeVersionInput {
	readonly planId: string;
	readonly planTitle: string;
	readonly version: string;
	/** Full immutable revision identifier (e.g. 64-char SHA-256) used in keys and reads. */
	readonly revision?: string;
	readonly latest?: boolean;
	readonly note?: string;
	readonly pages?: readonly ComparePageInput[];
}
export interface ComparePageInput {
	readonly name: string;
	readonly id?: string;
	readonly path?: string;
	readonly isTimeline?: boolean;
}

export interface CompareCommentInput {
	readonly id: string;
	readonly status:
		| 'waiting'
		| 'work'
		| 'working'
		| 'updated'
		| 'answered'
		| 'done'
		| 'ok'
		| 'resolved';
	readonly comparedWith?: string | null;
	readonly readyVersion?: string | null;
	readonly finalVersion?: string | null;
	readonly version?: string | null;
	readonly prototypeVersion?: string | number | null;
	readonly planId?: string | null;
	readonly waitingForOk?: boolean;
}

export interface CompareSide {
	readonly key: CompareKey;
	readonly kind: CompareTargetKind;
	readonly label: string;
	readonly version: string;
	readonly available: boolean;
	readonly unavailableReason: string | null;
	readonly fallbackKey: CompareKey | null;
	readonly fallbackLabel: string | null;
	readonly isFresh: boolean;
}

export interface ComparePickerEnvironmentOption {
	readonly id: string;
	readonly key: CompareKey;
	readonly name: string;
	readonly version?: string;
	readonly tone?: CompareTone;
	readonly subtitle: string;
	readonly soon?: boolean;
	readonly off?: boolean;
}

export interface ComparePickerBuildOption {
	readonly version: string;
	readonly key: CompareKey;
	readonly commit: string;
	readonly builtAt: string;
	readonly note: string;
	readonly openable: boolean;
	readonly unavailableReason?: string;
	readonly nearestKey?: CompareKey;
	readonly environments: readonly string[];
}

export interface ComparePickerPrototypeOption {
	readonly planId: string;
	readonly planTitle: string;
	readonly version: string;
	/** Full immutable revision identifier (e.g. 64-char SHA-256) preserved for reads. */
	readonly revision?: string;
	readonly key: CompareKey;
	readonly latest: boolean;
	readonly note: string;
}

export interface ComparePickerOptions {
	readonly environments: readonly ComparePickerEnvironmentOption[];
	readonly builds: readonly ComparePickerBuildOption[];
	readonly prototypeVersions: readonly ComparePickerPrototypeOption[];
}

export interface CompareProgressStep {
	readonly label: string;
	readonly state: 'done' | 'now' | 'pending';
	readonly spinning: boolean;
}
export interface CompareCommentProgress {
	readonly steps: readonly [
		CompareProgressStep,
		CompareProgressStep,
		CompareProgressStep,
		CompareProgressStep
	];
	readonly currentStep: 0 | 1 | 2 | 3 | 4;
	readonly waitingForOk: boolean;
	readonly readyVersion: string | null;
	readonly compareBeforeKey: CompareKey | null;
}

export interface CompareProjectionInput {
	readonly projectId: string;
	readonly authorized: boolean;
	readonly rightKey: CompareKey;
	readonly leftKey?: CompareKey | null;
	readonly currentPageIndex: number;
	readonly sync: boolean;
	readonly leftPageOverride?: number | null;
	readonly leftDeviceOverride?: string | null;
	readonly environments?: readonly CompareEnvironmentInput[];
	readonly builds?: readonly CompareBuildInput[];
	readonly prototypeVersions?: readonly ComparePrototypeVersionInput[];
	readonly comments?: readonly CompareCommentInput[];
	readonly activeCommentId?: string | null;
	readonly rightPages?: readonly ComparePageInput[];
}

export interface CompareProjection {
	readonly projectId: string;
	readonly left: CompareSide;
	readonly right: CompareSide;
	readonly sameVersion: boolean;
	readonly sync: boolean;
	readonly leftPageIndex: number;
	readonly missingPageTitle: string | null;
	readonly availableLeftPages: readonly ComparePageRef[];
	readonly leftDeviceOverride: string | null;
	readonly timelineSingleSideOnly: boolean;
	readonly picker: ComparePickerOptions;
	readonly commentProgress: CompareCommentProgress | null;
}

export interface CompareLastUsedEntry {
	readonly leftKey: CompareKey;
	readonly revision: string;
}

export type CompareLastUsedStore = Readonly<Record<string, CompareLastUsedEntry>>;

export interface CompareLastUsedUpdateInput {
	readonly authorized: boolean;
	readonly projectId: string;
	readonly subjectId: string;
	readonly leftKey: CompareKey;
	readonly expectedRevision: string;
	readonly currentRevision: string;
}

export interface CompareLastUsedUpdateResult {
	readonly saved: boolean;
	readonly replayed: boolean;
	readonly errorCode: CompareFactoryErrorCode | null;
	readonly store: CompareLastUsedStore;
}

export type {
	CompareBuildOpenIntent,
	CompareBuildOpenOptions,
	CompareBuildOpenResult,
	CompareFetcher,
	CompareSourcesLoadOptions,
	CompareSourcesLoadResult
} from './CompareFactory.adapter.types';
