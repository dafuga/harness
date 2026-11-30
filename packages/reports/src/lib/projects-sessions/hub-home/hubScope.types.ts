// @harness-uid u_lc2r6uxbj2
/** Which area of the Hub a page shows: Work, Personal or both together. */
export type HubScope = 'work' | 'personal' | 'both';

/** The area an item belongs to. Items are never tagged "both". */
export type HubArea = 'work' | 'personal';

export interface HubScopeCounts {
	total: number;
	work: number;
	personal: number;
	/** Plain-language breakdown, for example "3 work · 1 personal". */
	label: string;
}

/** Minimal key-value store, such as window.localStorage, so tests can pass a fake. */
export interface HubScopeStore {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}
