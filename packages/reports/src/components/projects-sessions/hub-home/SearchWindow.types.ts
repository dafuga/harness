import type { createSearchFactory } from '$reports/lib/projects-sessions/hub-home/SearchFactory';
import type {
	SearchKind,
	SearchKindFilter,
	SearchOpenedItem,
	SearchResultGroup,
	SearchResultItem
} from '$reports/lib/projects-sessions/hub-home/SearchFactory.types';
import type { HubPageId } from './hubPagesShell.types';

export type SearchOpenAction =
	| { type: 'task'; id: string }
	| { type: 'proj'; name: string }
	| { type: 'app'; name: string }
	| { type: 'part'; project: string; name: string }
	| { type: 'plan'; id: string }
	| { type: 'scm'; planId: string; commentId: string }
	| { type: 'apo'; project: string; commentId: string }
	| { type: 'agent'; id: string }
	| { type: 'computer'; id: string }
	| { type: 'srem'; id: string }
	| { type: 'sjob'; id: string }
	| { type: 'vreq'; id: string }
	| { type: 'go'; page: 'vault' | 'settings' };

export type SearchNavigationTarget =
	| {
			action: 'navigate';
			page: HubPageId;
			itemId: string;
			kind: SearchKind;
			route: string;
			sopen?: SearchOpenAction;
	  }
	| { action: 'vault'; itemId: string; kind: 'vault'; route: string; sopen?: SearchOpenAction };

export type SearchClient = ReturnType<typeof createSearchFactory>;

export interface SearchOpenHandlers {
	openTask?: (id: string) => void;
	openProject?: (name: string) => void;
	openApp?: (name: string) => void;
	openPart?: (project: string, name: string) => void;
	openPlan?: (id: string, commentId?: string) => void;
	openAppComment?: (project: string, commentId: string) => void;
	openAgent?: (id: string) => void;
	openComputer?: (id: string) => void;
	openReminder?: (id: string) => void;
	openJob?: (id: string) => void;
	openVaultRequest?: (id: string) => void;
	onNavigate: (page: HubPageId) => void;
	onOpenVault?: () => void;
	onOpenItem?: (target: SearchNavigationTarget, item: SearchResultItem | SearchOpenedItem) => void;
}

export interface SearchShellOptions {
	getFactory: () => SearchClient | undefined;
	getAccountId: () => string | undefined;
	getMockMode: () => boolean;
	getInitialOpen: () => boolean;
	getCallbacks: () => SearchOpenHandlers;
}

export interface SearchWindowProps {
	/** Controls whether the search window is rendered. Defaults to true. */
	open?: boolean;
	/** Current search query text. */
	text?: string;
	/** Active kind filter chip. Defaults to 'all'. */
	kind?: SearchKindFilter;
	/** Grouped search results keyed by kind (matches Opus SearchWindow contract). */
	resultsByKind?: Partial<Record<SearchKind, SearchResultItem[]>>;
	/** Up to five recently opened items saved on this device. */
	openedLast?: readonly SearchOpenedItem[];
	/** Shows loading state while a search is running. */
	loading?: boolean;
	/** Quiet status flag when results come from cached on-device entries. */
	offlineFallback?: boolean;
	/** Quiet status flag when the server index is catching up. */
	indexBehind?: boolean;
	/** Explicit unavailable state message or flag; never shows sample work. */
	unavailable?: string | boolean;
	/** Optional quiet status note rendered below the main list. */
	statusMessage?: string;
	/** Element to restore keyboard focus to when SearchWindow closes. */
	returnFocusTo?: HTMLElement | null;
	/** Optional host class added to the overlay root. */
	className?: string;
	/** Called when the user types or clears the search query. */
	onTextChange?: (text: string) => void;
	/** Called when the user selects a kind filter chip. */
	onKindPick?: (kind: SearchKindFilter) => void;
	/** Called when the user opens a result or recent item. */
	onResultOpen?: (item: SearchResultItem | SearchOpenedItem) => void;
	/** Called when the user closes SearchWindow. */
	onClose?: () => void;
	/** Optional retry callback shown in unavailable state. */
	onRetry?: () => void;
}

export interface SearchFilterOption {
	id: SearchKindFilter;
	label: string;
}

export interface SearchWindowGroup extends SearchResultGroup {
	totalCount?: number;
}

export interface SearchWindowDisplayState {
	mode: 'unavailable' | 'loading' | 'results' | 'opened-last' | 'empty' | 'no-matches';
	groups: SearchWindowGroup[];
	flatItems: Array<SearchResultItem | SearchOpenedItem>;
	emptyText: string;
	quietNotice: string | null;
}
