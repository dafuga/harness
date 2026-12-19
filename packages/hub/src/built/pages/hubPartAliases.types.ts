export type HubPartKind = 'page' | 'component' | 'factory';
export type HubFactorySide = 'App' | 'Server' | 'Build tools';

export interface HubPartAliasEntry {
	readonly canonical: string;
	readonly kind: HubPartKind;
	readonly plainName: string;
	readonly was: readonly string[];
	readonly side?: HubFactorySide;
}

export type HubPartAmbiguityReason = 'app-server-ambiguity' | 'multiple-matches';

export type HubPartLookupResult<T extends { name: string }> =
	| {
			readonly status: 'resolved';
			readonly part: T;
			readonly registeredId: string;
			readonly canonicalName: string;
			readonly matchedBy: 'registered' | 'canonical' | 'alias';
	  }
	| {
			readonly status: 'ambiguous';
			readonly query: string;
			readonly reason: HubPartAmbiguityReason;
			readonly candidates: readonly string[];
	  }
	| {
			readonly status: 'not-found';
			readonly query: string;
	  };

export type HubPartCanonicalResolution =
	| {
			readonly status: 'resolved';
			readonly entry: HubPartAliasEntry;
			readonly matchedBy: 'canonical' | 'alias';
	  }
	| {
			readonly status: 'ambiguous';
			readonly query: string;
			readonly reason: HubPartAmbiguityReason;
			readonly candidates: readonly string[];
	  }
	| {
			readonly status: 'not-found';
			readonly query: string;
	  };
