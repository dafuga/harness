import type {
	SearchKind,
	SearchKindFilter,
	SearchResultGroup,
	SearchResultItem
} from '$reports/lib/projects-sessions/hub-home/SearchFactory.types';

export interface SearchCallerSession {
	actor: { id: string };
	kind: 'browser' | 'native' | string;
	resource?: string;
}

export interface SearchSessionResolver {
	resolve(request: Request): Promise<SearchCallerSession | null>;
}

export interface SearchIndexEntry extends SearchResultItem {
	projectId?: string;
	ownerId?: string;
	visibility?: 'owner' | 'project' | 'private';
}

export interface SearchIndexChange {
	op: 'upsert' | 'delete';
	kind: SearchKind;
	id: string;
	entry?: Partial<SearchIndexEntry> & Record<string, unknown>;
}

export interface SearchIndexSnapshot {
	version: number;
	updatedAt: string;
	entries: SearchIndexEntry[];
}

export interface SearchIndexStore {
	read(): Promise<SearchIndexSnapshot | null>;
	write(snapshot: SearchIndexSnapshot): Promise<void>;
}

export interface SearchServerQuery {
	text: string;
	kind?: SearchKindFilter;
	limitPerKind?: number;
	caller: SearchCallerSession;
}

export interface SearchServerResult {
	groups: SearchResultGroup[];
	results: SearchResultItem[];
	totalCount: number;
	indexBehind: boolean;
	catchUpScheduled: boolean;
}

export interface SearchServerDeps {
	ownerId: string;
	sessions?: SearchSessionResolver | null;
	index?: SearchIndexStore | null;
	now: number;
	latestSourceVersion?: number | (() => number | Promise<number>);
	canOpen?: (caller: SearchCallerSession, entry: SearchIndexEntry) => boolean;
	scheduleCatchUp?: (currentVersion: number, targetVersion: number | null) => void | Promise<void>;
}
