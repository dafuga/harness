import { createSearchFactory } from '$reports/lib/projects-sessions/hub-home/SearchFactory';
import type {
	SearchKind,
	SearchKindFilter,
	SearchOpenedItem,
	SearchResultItem
} from '$reports/lib/projects-sessions/hub-home/SearchFactory.types';
import { createHubSearchRemote, isSearchShortcut, navigateSearchResult } from './SearchWindow';
import type { SearchClient, SearchShellOptions } from './SearchWindow.types';

/** Reactive SearchWindow state controller used by AppShell and focused tests. */
export class SearchShellState {
	readonly #options: SearchShellOptions;
	readonly #liveFactory: SearchClient;
	readonly #offlineFactory: SearchClient;
	#opened = $state<boolean | null>(null);
	#openedOverride = $state<SearchOpenedItem[] | null>(null);
	#requestId = 0;
	text = $state('');
	kind = $state<SearchKindFilter>('all');
	resultsByKind = $state<Partial<Record<SearchKind, SearchResultItem[]>>>({});
	loading = $state(false);
	offlineFallback = $state(false);
	indexBehind = $state(false);
	returnFocusTo = $state<HTMLElement | null>(null);

	constructor(options: SearchShellOptions) {
		this.#options = options;
		const storage = typeof window === 'undefined' ? null : window.localStorage;
		this.#liveFactory = createSearchFactory({ searchRemote: createHubSearchRemote(), storage });
		this.#offlineFactory = createSearchFactory({ storage });
	}

	get client(): SearchClient {
		return (
			this.#options.getFactory() ??
			(this.#options.getMockMode() ? this.#offlineFactory : this.#liveFactory)
		);
	}

	get open(): boolean {
		return this.#opened ?? this.#options.getInitialOpen();
	}

	get openedLast(): SearchOpenedItem[] {
		return this.#openedOverride ?? this.client.getOpenedLast();
	}

	show(origin?: EventTarget | null): void {
		const hasHtmlElement = typeof HTMLElement !== 'undefined';
		if (hasHtmlElement && origin instanceof HTMLElement) {
			origin.closest('details')?.removeAttribute('open');
			this.returnFocusTo = origin;
		} else if (
			hasHtmlElement &&
			typeof document !== 'undefined' &&
			document.activeElement instanceof HTMLElement
		) {
			this.returnFocusTo = document.activeElement;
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
			this.loading = false;
			this.offlineFallback = false;
			this.indexBehind = false;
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
		this.#openedOverride = this.client.openResult(item);
		this.close();
		return navigateSearchResult(item, this.#options.getCallbacks());
	}

	handleKeydown(event: KeyboardEvent): void {
		if (!isSearchShortcut(event)) return;
		event.preventDefault();
		if (!this.open) this.show();
	}
}
