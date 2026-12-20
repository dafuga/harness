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
import {
	createHubSearchRemote,
	isSearchShortcut,
	isSearchSlashShortcut,
	resolveSearchNavigation
} from './SearchWindow';
import type {
	SearchClient,
	SearchNavigationTarget,
	SearchOpenAction,
	SearchOpenHandlers,
	SearchShellOptions
} from './SearchWindow.types';

const SOPEN_BY_OP: Readonly<
	Record<string, (a: string, b: string) => SearchOpenAction | undefined>
> = {
	task: (a) => (a ? { type: 'task', id: a } : undefined),
	proj: (a) => (a ? { type: 'proj', name: a } : undefined),
	app: (a) => (a ? { type: 'app', name: a } : undefined),
	part: (a, b) => (a && b ? { type: 'part', project: a, name: b } : undefined),
	plan: (a) => (a ? { type: 'plan', id: a } : undefined),
	scm: (a, b) => (a && b ? { type: 'scm', planId: a, commentId: b } : undefined),
	apo: (a, b) => (a && b ? { type: 'apo', project: a, commentId: b } : undefined),
	agent: (a) => (a ? { type: 'agent', id: a } : undefined),
	computer: (a) => (a ? { type: 'computer', id: a } : undefined),
	srem: (a) => (a ? { type: 'srem', id: a } : undefined),
	sjob: (a) => (a ? { type: 'sjob', id: a } : undefined),
	vreq: (a) => (a ? { type: 'vreq', id: a } : undefined),
	go: (a) => (a === 'vault' || a === 'settings' ? { type: 'go', page: a } : undefined)
};
const SOPEN_BY_KIND: Readonly<
	Record<SearchKind, (i: SearchResultItem | SearchOpenedItem) => SearchOpenAction>
> = {
	tasks: (i) => ({ type: 'task', id: i.id }),
	parts: (i) => ({ type: 'part', project: i.project ?? '', name: i.id }),
	plans: (i) => ({ type: 'plan', id: i.id }),
	agents: (i) => ({ type: 'agent', id: i.id }),
	comments: (i) => ({ type: 'task', id: i.id }),
	schedules: (i) =>
		i.route?.includes('view=jobs') ? { type: 'sjob', id: i.id } : { type: 'srem', id: i.id },
	vault: () => ({ type: 'go', page: 'vault' }),
	settings: () => ({ type: 'go', page: 'settings' })
};
/** Parses an Opus `parts/search.js` `sopen` action token into a typed action. */
export function parseSearchAction(raw?: string): SearchOpenAction | undefined {
	if (!raw) return undefined;
	const [op, a = '', b = ''] = raw.split(':');
	return Object.hasOwn(SOPEN_BY_OP, op) ? SOPEN_BY_OP[op](a, b) : undefined;
}
/** Derives the exact `parts/search.js` `sopen` action from a search result item. */
export const deriveSearchAction = (item: SearchResultItem | SearchOpenedItem): SearchOpenAction =>
	parseSearchAction(item.action) ?? SOPEN_BY_KIND[item.kind](item);

const cssEscape = (id: string) =>
	typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id.replace(/"/g, '\\"');
/** Scrolls and gently flashes `[data-id="<id>"]` matching `parts/search.js` `flash()`. */
export function flashSearchTarget(id: string): void {
	if (typeof document === 'undefined' || !id) return;
	const el = document.querySelector(
		`#main [data-id="${cssEscape(id)}"], [data-id="${cssEscape(id)}"]`
	) as HTMLElement | null;
	if (!el) return;
	el.scrollIntoView?.({ block: 'center' });
	if (
		typeof window !== 'undefined' &&
		window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
	)
		return;
	el.animate?.(
		[
			{ background: 'color-mix(in srgb, var(--hx-color-primary) 26%, transparent)' },
			{ background: 'transparent' }
		],
		{ duration: 1400 }
	);
}

function invokeExactSopen(a: SearchOpenAction, cb: SearchOpenHandlers): boolean {
	const handlers: Record<SearchOpenAction['type'], () => boolean> = {
		task: () => (cb.openTask && a.type === 'task' ? (cb.openTask(a.id), true) : false),
		proj: () => (cb.openProject && a.type === 'proj' ? (cb.openProject(a.name), true) : false),
		app: () => (cb.openApp && a.type === 'app' ? (cb.openApp(a.name), true) : false),
		part: () => (cb.openPart && a.type === 'part' ? (cb.openPart(a.project, a.name), true) : false),
		plan: () => (cb.openPlan && a.type === 'plan' ? (cb.openPlan(a.id), true) : false),
		scm: () =>
			cb.openPlan && a.type === 'scm' ? (cb.openPlan(a.planId, a.commentId), true) : false,
		apo: () =>
			cb.openAppComment && a.type === 'apo'
				? (cb.openAppComment(a.project, a.commentId), true)
				: false,
		agent: () => (cb.openAgent && a.type === 'agent' ? (cb.openAgent(a.id), true) : false),
		computer: () =>
			cb.openComputer && a.type === 'computer' ? (cb.openComputer(a.id), true) : false,
		srem: () =>
			cb.openReminder && a.type === 'srem'
				? (cb.openReminder(a.id), flashSearchTarget(a.id), true)
				: false,
		sjob: () =>
			cb.openJob && a.type === 'sjob' ? (cb.openJob(a.id), flashSearchTarget(a.id), true) : false,
		vreq: () =>
			cb.openVaultRequest && a.type === 'vreq' ? (cb.openVaultRequest(a.id), true) : false,
		go: () => false
	};
	return handlers[a.type]();
}

/** Dispatches the exact `parts/search.js` `sopen` action; falls back to page/vault navigation if unwired. */
export function dispatchSearchOpen(
	item: SearchResultItem | SearchOpenedItem,
	cb: SearchOpenHandlers
): SearchNavigationTarget {
	const sopen = deriveSearchAction(item);
	const target = { ...resolveSearchNavigation(item), sopen };
	cb.onOpenItem?.(target, item);
	if (invokeExactSopen(sopen, cb)) return target;
	if (target.action === 'vault') cb.onOpenVault?.();
	else cb.onNavigate(target.page);
	return target;
}

/** Reactive SearchWindow state controller scoped per account with exact `sopen` dispatch. */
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
		this.loading = this.offlineFallback = this.indexBehind = false;
	}
	show(origin?: EventTarget | null): void {
		if (typeof HTMLElement !== 'undefined') {
			if (origin instanceof HTMLElement) {
				origin.closest('details')?.removeAttribute('open');
				this.returnFocusTo = origin;
			} else if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement)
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
	openResult(item: SearchResultItem | SearchOpenedItem): SearchNavigationTarget {
		const safe = sanitizeSearchResultItem(item as SearchResultItem);
		this.#openedOverride = this.client.openResult(safe);
		this.selectedItem = safe;
		this.close();
		const target = dispatchSearchOpen(safe, this.#options.getCallbacks());
		if (typeof window !== 'undefined' && isSafeSearchRoute(target.route))
			window.history?.replaceState?.(window.history.state, '', target.route);
		return target;
	}
	handleKeydown(event: KeyboardEvent): void {
		if (isSearchShortcut(event)) {
			event.preventDefault();
			if (this.open) this.close();
			else this.show();
			return;
		}
		if (!this.open && isSearchSlashShortcut(event)) {
			event.preventDefault();
			this.show();
		}
	}
}
