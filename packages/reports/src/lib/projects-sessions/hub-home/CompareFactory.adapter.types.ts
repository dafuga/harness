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

export interface CompareSourcesLoadOptions {
	readonly projectId: string;
	readonly prototypeProjectSlug?: string;
	readonly fetcher?: CompareFetcher;
}

export type CompareSourcesLoadResult =
	| {
			readonly ok: true;
			readonly projectId: string;
			readonly revision: string;
			readonly buildsRevision: string | null;
			readonly environments: readonly CompareEnvironmentInput[];
			readonly builds: readonly CompareBuildInput[];
			readonly prototypeVersions: readonly ComparePrototypeVersionInput[];
			readonly comments: readonly CompareCommentInput[];
	  }
	| {
			readonly ok: false;
			readonly reason: CompareFactoryErrorCode;
			readonly status?: number;
			readonly message: string;
	  };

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
