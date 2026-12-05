// @harness-uid u_hm4xclsvgq
import { HUB_LISTS_PATH } from '$reports/lib/projects-sessions/hub-home/hubLists';
import { createHubListsActions } from '$reports/lib/projects-sessions/hub-home/hubListsActions';
import type {
	HubListAction,
	HubListWireMutation,
	HubListsSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubLists.types';
import type {
	ClientCore,
	ClientState,
	HubListsClient,
	HubListsClientOptions
} from './hubListsClient.types';

const OFFLINE_READ = 'You are offline. Showing the lists saved on this device.';
const OFFLINE_NO_CACHE = 'You are offline, and no lists are saved on this device yet.';
const OFFLINE_WRITE = 'You are offline. Lists cannot change until the connection returns.';
const LOAD_FAILED = 'Lists could not be loaded. Try again.';
const SAVE_FAILED = 'That change was not saved. Try again.';
const CONFLICT = 'These lists changed elsewhere. The latest version is shown; try again.';

function browserStorage(): Storage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

function cacheKey(userId: string): string {
	return `harness.hub.lists.v1:${userId}`;
}

/** Accepts only data shaped like a lists snapshot; anything else is ignored, never trusted. */
function parseSnapshot(value: unknown): HubListsSnapshot | null {
	if (typeof value !== 'object' || value === null) return null;
	const candidate = value as Partial<HubListsSnapshot>;
	const valid = Array.isArray(candidate.lists) && typeof candidate.revision === 'number';
	return valid ? (candidate as HubListsSnapshot) : null;
}

function readCache(core: ClientCore): HubListsSnapshot | null {
	if (!core.storage) return null;
	try {
		const raw = core.storage.getItem(cacheKey(core.userId));
		return raw === null ? null : parseSnapshot(JSON.parse(raw));
	} catch {
		return null;
	}
}

function writeCache(core: ClientCore, snapshot: HubListsSnapshot): void {
	try {
		core.storage?.setItem(cacheKey(core.userId), JSON.stringify(snapshot));
	} catch {
		// Full or blocked storage keeps the lists working; they simply are not cached.
	}
}

async function readJson(res: Response): Promise<unknown> {
	try {
		return await res.json();
	} catch {
		return null;
	}
}

/** Resolves to the response, or `null` when the request never reached the server. */
async function send(core: ClientCore, init?: RequestInit): Promise<Response | null> {
	try {
		return await core.fetcher(core.endpoint, { credentials: 'include', ...init });
	} catch {
		return null;
	}
}

function applySnapshot(core: ClientCore, snapshot: HubListsSnapshot): void {
	core.state.snapshot = snapshot;
	core.state.offline = false;
	core.state.error = null;
	writeCache(core, snapshot);
}

/** Read-only fallback: show the saved copy (or the one already in memory) and say so. */
function fallBackToCache(core: ClientCore): void {
	const shown = readCache(core) ?? core.state.snapshot;
	core.state.snapshot = shown;
	core.state.offline = true;
	core.state.error = shown ? OFFLINE_READ : OFFLINE_NO_CACHE;
}

async function loadSnapshot(core: ClientCore): Promise<void> {
	core.state.loading = true;
	try {
		const res = await send(core);
		if (!res) {
			fallBackToCache(core);
			return;
		}
		const next = res.ok ? parseSnapshot(await readJson(res)) : null;
		if (next) applySnapshot(core, next);
		else core.state.error = LOAD_FAILED;
	} finally {
		core.state.loading = false;
	}
}

async function mutateList(
	core: ClientCore,
	action: HubListAction
): Promise<HubListsSnapshot | null> {
	if (core.state.offline) {
		core.state.error = OFFLINE_WRITE;
		return null;
	}
	const body: HubListWireMutation = core.state.snapshot
		? { ...action, expectedRevision: core.state.snapshot.revision }
		: action;
	const res = await send(core, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body)
	});
	if (!res) {
		fallBackToCache(core);
		core.state.error = OFFLINE_WRITE;
		return null;
	}
	if (res.status === 409) {
		await loadSnapshot(core);
		if (core.state.error === null) core.state.error = CONFLICT;
		return null;
	}
	const next = res.ok ? parseSnapshot(await readJson(res)) : null;
	if (!next) {
		core.state.error = SAVE_FAILED;
		return null;
	}
	applySnapshot(core, next);
	return next;
}

function resolveCore(options: HubListsClientOptions): ClientCore {
	const state = $state<ClientState>({
		snapshot: null,
		offline: false,
		loading: false,
		error: null
	});
	const fetcher: typeof fetch = options.fetcher ?? ((input, init) => fetch(input, init));
	return {
		state,
		userId: options.userId ?? 'owner',
		endpoint: options.endpoint ?? HUB_LISTS_PATH,
		fetcher,
		storage: options.storage === undefined ? browserStorage() : options.storage
	};
}

/** Creates the reactive lists store for the Hub page, reading `/api/hub-lists` with a local cache. */
export function createHubListsClient(options: HubListsClientOptions = {}): HubListsClient {
	const core = resolveCore(options);
	const mutate = (action: HubListAction) => mutateList(core, action);
	return {
		get snapshot() {
			return core.state.snapshot;
		},
		get offline() {
			return core.state.offline;
		},
		get loading() {
			return core.state.loading;
		},
		get error() {
			return core.state.error;
		},
		load: () => loadSnapshot(core),
		mutate,
		actions: createHubListsActions(mutate)
	};
}
