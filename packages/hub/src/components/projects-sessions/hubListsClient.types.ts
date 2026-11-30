// @harness-uid u_hm4xcl7qdz
import type {
	HubListAction,
	HubListsActions,
	HubListsSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubLists.types';

/** Options for the Hub Lists client. Every field is optional; defaults suit the Hub page. */
export interface HubListsClientOptions {
	/** Scopes the offline cache key, so two signed-in people never read each other's lists. */
	userId?: string;
	/** Overrides the lists API path; defaults to `/api/hub-lists`. */
	endpoint?: string;
	/** Overrides `fetch`, for tests and for hosts that wrap requests. */
	fetcher?: typeof fetch;
	/** Offline cache. Pass `null` to disable caching; omit it to use `localStorage` when present. */
	storage?: Storage | null;
}

/** The reactive fields the store exposes; written only by the client functions. */
export interface ClientState {
	snapshot: HubListsSnapshot | null;
	offline: boolean;
	loading: boolean;
	error: string | null;
}

/** Everything one client needs at hand: its reactive state plus resolved options. */
export interface ClientCore {
	state: ClientState;
	userId: string;
	endpoint: string;
	fetcher: typeof fetch;
	storage: Storage | null;
}

/** Reactive lists store: the last loaded snapshot, plus offline and error state. */
export interface HubListsClient {
	readonly snapshot: HubListsSnapshot | null;
	readonly offline: boolean;
	readonly loading: boolean;
	readonly error: string | null;
	/** Fetches the latest lists; falls back to the cached copy, read-only, when the network fails. */
	load(): Promise<void>;
	/** Posts one action with the current revision; resolves to the new snapshot, or `null` on failure. */
	mutate(action: HubListAction): Promise<HubListsSnapshot | null>;
	/** Typed callbacks for every list and item action, built on `mutate`. */
	actions: HubListsActions;
}
