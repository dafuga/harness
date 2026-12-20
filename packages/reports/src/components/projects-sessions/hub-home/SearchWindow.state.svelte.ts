import {
	createSearchFactory,
	isSafeSearchRoute,
	sanitizeSearchResultItem
} from '$reports/lib/projects-sessions/hub-home/SearchFactory';
import type {
	SearchKind,
	SearchKindFilter,
	SearchOpenedItem,
	SearchResultItem
} from '$reports/lib/projects-sessions/hub-home/SearchFactory.types';
import { createHubSearchRemote, isSearchShortcut, navigateSearchResult } from './SearchWindow';
import type { SearchClient, SearchShellOptions } from './SearchWindow.types';

/** Reactive SearchWindow state controller scoped per account with exact item opening. */
export class SearchShellState {
	readonly #options: SearchShellOptions;
	readonly #storage: Storage | null;
	#cachedKey = '';
	#cachedClient: SearchClient | null = null;
	#opened = $state<boolean | null>(null);
	#openedOverride = $state<SearchOpenedItem[] | null>(null);
	#requestId = 0;
	text = $state('');
	kind = $state<SearchKindFilter>('all');
	resultsByKind = $state<Partial<Record<SearchKind, SearchResultItem[]>>>({});
	selectedItem = $state<SearchResultItem | null>(null);
	loading = $state(false);
	offlineFallback = $state(false);
	indexBehind = $state(false);
	returnFocusTo = $state<HTMLElement | null>(null);

	constructor(options: SearchShellOptions) {
		this.#options = options;
		this.#storage = typeof window === 'undefined' ? null : window.localStorage;
	}

	get client(): SearchClient {
		const injected = this.#options.getFactory();
		if (injected) return injected;
		const accountId = this.#options.getAccountId()?.trim() || null;
		const key = `${this.#options.getMockMode() ? 'mock' : 'live'}:${accountId ?? ''}`;
		if (this.#cachedClient && this.#cachedKey === key) return this.#cachedClient;
		this.#cachedKey = key;
		const searchRemote = this.#options.getMockMode() ? undefined : createHubSearchRemote();
		this.#cachedClient = createSearchFactory({ searchRemote, storage: this.#storage, accountId });
		return this.#cachedClient;
	}

	get open(): boolean {
		return this.#opened ?? this.#options.getInitialOpen();
	}

	get openedLast(): SearchOpenedItem[] {
		return this.#openedOverride ?? this.client.getOpenedLast();
	}

	resetForAccount(): void {
		this.#requestId += 1;
		this.text = '';
		this.kind = 'all';
		this.resultsByKind = {};
		this.#openedOverride = null;
		this.selectedItem = null;
		this.loading = false;
		this.offlineFallback = false;
		this.indexBehind = false;
	}

	show(origin?: EventTarget | null): void {
		if (typeof HTMLElement !== 'undefined') {
			if (origin instanceof HTMLElement) {
				origin.closest('details')?.removeAttribute('open');
				this.returnFocusTo = origin;
			} else if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
				this.returnFocusTo = document.activeElement;
			}
		}
		this.#openedOverride = this.client.getOpenedLast();
		this.#opened = true;
	}

	close(): void {
		this.#requestId += 1;
		this.loading = false;
		this.#opened = false;
	}

	async run(nextText: string, nextKind: SearchKindFilter): Promise<void> {
		this.text = nextText;
		this.kind = nextKind;
		const id = ++this.#requestId;
		if (!nextText.trim()) {
			this.resultsByKind = {};
			this.loading = this.offlineFallback = this.indexBehind = false;
			return;
		}
		this.loading = true;
		const next = await this.client.search({ text: nextText, kind: nextKind });
		if (id !== this.#requestId) return;
		this.resultsByKind = next.resultsByKind;
		this.#openedOverride = next.openedLast;
		this.offlineFallback = next.offlineFallback;
		this.indexBehind = next.indexBehind;
		this.loading = false;
	}

	openResult(item: SearchResultItem | SearchOpenedItem) {
		const safe = sanitizeSearchResultItem(item as SearchResultItem);
		this.#openedOverride = this.client.openResult(safe);
		this.selectedItem = safe;
		this.close();
		const target = navigateSearchResult(safe, this.#options.getCallbacks());
		if (typeof window !== 'undefined' && isSafeSearchRoute(target.route)) {
			window.history?.replaceState?.(window.history.state, '', target.route);
		}
		return target;
	}

	handleKeydown(event: KeyboardEvent): void {
		if (!isSearchShortcut(event)) return;
		event.preventDefault();
		if (!this.open) this.show();
	}
}
