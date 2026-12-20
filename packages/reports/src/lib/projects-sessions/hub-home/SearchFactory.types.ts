export const SEARCH_KINDS = [
	'tasks',
	'parts',
	'plans',
	'agents',
	'comments',
	'schedules',
	'vault',
	'settings'
] as const;

export type SearchKind = (typeof SEARCH_KINDS)[number];
export type SearchKindFilter = 'all' | SearchKind;

export interface SearchResultItem {
	id: string;
	kind: SearchKind;
	title: string;
	project?: string;
	subtitle?: string;
	snippet?: string;
	route?: string;
	/** Exact prototype sopen action token (e.g. `task:<id>`, `plan:<id>`, `srem:<id>`, `sjob:<id>`). */
	action?: string;
	status?: string;
	updatedAt?: string;
	score?: number;
}

export interface SearchResultGroup {
	kind: SearchKind;
	label: string;
	items: SearchResultItem[];
}

export interface SearchOpenedItem {
	id: string;
	kind: SearchKind;
	title: string;
	project?: string;
	route?: string;
	action?: string;
	openedAt: string;
}

export interface SearchRemoteResponse {
	groups?: SearchResultGroup[];
	results?: SearchResultItem[];
	indexBehind?: boolean;
	catchUpScheduled?: boolean;
}

export interface SearchStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

export interface SearchQueryInput {
	text: string;
	kind?: SearchKindFilter;
	limitPerKind?: number;
}

export type SearchErrorCode = 'SERVER_OFFLINE' | 'NO_MATCHES';

export interface SearchState {
	text: string;
	kind: SearchKindFilter;
	groups: SearchResultGroup[];
	resultsByKind: Partial<Record<SearchKind, SearchResultItem[]>>;
	openedLast: SearchOpenedItem[];
	offlineFallback: boolean;
	indexBehind: boolean;
	catchUpScheduled: boolean;
	suggestion: string | null;
	notice: string | null;
	error: SearchErrorCode | null;
}

export interface SearchFactoryDeps {
	searchRemote?: (input: SearchQueryInput) => Promise<SearchRemoteResponse>;
	cachedEntries?: () => readonly SearchResultItem[];
	storage?: SearchStorage | null;
	/** Account scope for device-local opened-last history; missing disables cross-session persistence. */
	accountId?: string | null;
	now?: () => number;
	limitPerKind?: number;
}
