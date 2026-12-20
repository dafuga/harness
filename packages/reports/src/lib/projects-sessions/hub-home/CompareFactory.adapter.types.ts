import type {
	CompareBuildInput,
	CompareEnvironmentInput,
	CompareFactoryErrorCode,
	CompareCommentInput,
	ComparePrototypeVersionInput
} from './CompareFactory.types';

export interface CompareBuildOpenIntent {
	readonly action: 'open';
	readonly method: 'POST';
	readonly endpoint: string;
	readonly projectId: string;
	readonly version: string;
	readonly commit: string | null;
	readonly address: string | null;
	readonly expectedRevision: string;
	readonly currentRevision: string;
	readonly idempotencyKey: string;
	readonly replayed: boolean;
	readonly typedIntentOnly: true;
	readonly liveCall: false;
	readonly executedProductionAction: false;
}

export type CompareFetcher = (input: string, init?: RequestInit) => Promise<Response>;

export interface CompareCommentRow {
	readonly id: string;
	readonly projectId?: string;
	readonly versionId?: string;
	readonly revision?: string;
	readonly visible?: boolean;
	readonly status: CompareCommentInput['status'];
	readonly comparedWith?: string | null;
	readonly readyVersion?: string | null;
	readonly finalVersion?: string | null;
	readonly waitingForOk?: boolean;
	readonly taskReceipt?: unknown;
	readonly updatedVersion?: string;
	readonly verifiedEvidence?: unknown;
}

export type CompareCommentReceiptState =
	| 'queued'
	| 'working'
	| 'updated'
	| 'answered'
	| 'refused'
	| 'unconfirmed';

export interface CompareValidReceipt {
	readonly receiptId: string;
	readonly taskId: string;
	readonly idempotencyKey: string;
	readonly projectId: string;
	readonly commentId: string;
	readonly revision: string;
	readonly state: CompareCommentReceiptState;
	readonly replayed: boolean;
	readonly recordedAt: string;
	readonly compareVersion?: string;
	readonly version?: string;
	readonly evidence?: unknown;
	readonly reason?: string;
}

export interface CompareReceiptScope {
	readonly projectId?: string;
	readonly commentId?: string;
	readonly revision?: string;
	readonly taskId?: string;
	readonly version?: string;
}

export type CompareJsonFetchResult = { ok: true; data: unknown } | { ok: false; status: number };

export interface CompareWatchCtx {
	source: CompareSourcesSuccess;
	stopped: boolean;
	attempts: number;
	consecutiveErrors: number;
	timer: ReturnType<typeof setTimeout> | null;
	inFlight: AbortController | null;
	readonly maxAttempts: number;
	readonly maxErrors: number;
	readonly intervalMs: number;
	readonly options: CompareRefreshWatchOptions;
	readonly onAbort: () => void;
}

export interface CompareCommentReceiptSummary {
	readonly commentId: string;
	readonly taskId: string;
	readonly idempotencyKey: string;
	readonly state: CompareCommentReceiptState;
	readonly compareVersion?: string;
	readonly verifiedVersion?: string;
	readonly reason?: string;
}

export interface CompareSourcesLoadOptions {
	readonly projectId: string;
	readonly prototypeProjectSlug?: string;
	readonly fetcher?: CompareFetcher;
	readonly refresh?: boolean;
	readonly signal?: AbortSignal;
}

export interface CompareSourcesSuccess {
	readonly ok: true;
	readonly projectId: string;
	readonly revision: string;
	readonly buildsRevision: string | null;
	readonly environments: readonly CompareEnvironmentInput[];
	readonly builds: readonly CompareBuildInput[];
	readonly prototypeVersions: readonly ComparePrototypeVersionInput[];
	readonly comments: readonly CompareCommentInput[];
	readonly commentReceipts?: Readonly<Record<string, CompareCommentReceiptSummary>>;
}

export interface CompareSourcesFailure {
	readonly ok: false;
	readonly reason: CompareFactoryErrorCode;
	readonly status?: number;
	readonly message: string;
	readonly aborted?: boolean;
}

export type CompareSourcesLoadResult = CompareSourcesSuccess | CompareSourcesFailure;

export interface CompareSourcesRefreshOptions {
	readonly slug?: string | null;
	readonly fetcher?: CompareFetcher;
	readonly signal?: AbortSignal;
}

export type CompareSourcesRefreshResult =
	| {
			readonly ok: true;
			readonly source: CompareSourcesSuccess;
			readonly changed: boolean;
			readonly hasActive: boolean;
			readonly newBuilds: readonly CompareBuildInput[];
			readonly newPrototypeVersions: readonly ComparePrototypeVersionInput[];
	  }
	| {
			readonly ok: false;
			readonly aborted: boolean;
			readonly reason: CompareFactoryErrorCode;
			readonly status?: number;
			readonly message: string;
	  };

export type CompareRefreshOutcome = 'settled' | 'exhausted' | 'cancelled' | 'error';

export interface CompareRefreshUpdate {
	readonly source: CompareSourcesSuccess;
	readonly changed: boolean;
	readonly hasActive: boolean;
	readonly attempt: number;
	readonly maxAttempts: number;
	readonly newBuilds: readonly CompareBuildInput[];
	readonly newPrototypeVersions: readonly ComparePrototypeVersionInput[];
}

export interface CompareRefreshWatchOptions {
	readonly slug?: string | null;
	readonly intervalMs?: number;
	readonly maxAttempts?: number;
	readonly maxConsecutiveErrors?: number;
	readonly refreshFirst?: boolean;
	readonly signal?: AbortSignal;
	readonly fetcher?: CompareFetcher;
	readonly onUpdate: (update: CompareRefreshUpdate) => void;
	readonly onDone?: (
		outcome: CompareRefreshOutcome,
		info: { readonly attempts: number; readonly error?: string }
	) => void;
}

export interface CompareBuildOpenOptions {
	readonly projectId: string;
	readonly version: string;
	readonly expectedRevision: string;
	readonly idempotencyKey?: string;
	readonly fetcher?: CompareFetcher;
}

export type CompareBuildOpenResult =
	| { readonly ok: true; readonly intent: CompareBuildOpenIntent }
	| {
			readonly ok: false;
			readonly reason: CompareFactoryErrorCode;
			readonly status?: number;
			readonly message: string;
			readonly nearestOpenableVersion?: string;
	  };
