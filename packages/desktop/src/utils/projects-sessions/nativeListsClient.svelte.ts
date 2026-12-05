// @harness-uid u_nlcl2svl4q
import { createHubListsActions } from '$reports/lib/projects-sessions/hub-home/hubListsActions';
import type {
	HomeListsSource,
	HubListAction,
	HubListsSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubLists.types';
import { readCachedLists, writeCachedLists } from './nativeListsBridge';
import type { NativeListsClient, NativeListsOptions } from './nativeListsClient.types';

const OFFLINE_MESSAGE = 'Offline: changes are not saved until the connection returns.';
const NOT_LOADED_MESSAGE = 'Lists have not loaded yet.';

/** Holds the Lists state for one client: live snapshot, offline flag and last error. */
class NativeListsState {
	snapshot = $state<HubListsSnapshot | null>(null);
	offline = $state(false);
	error = $state<string | null>(null);
	private readonly userId: string;
	private readonly storage: Storage | null;

	constructor(
		private readonly getSource: () => HomeListsSource | undefined,
		options: NativeListsOptions
	) {
		this.userId = options.userId ?? 'owner';
		this.storage = options.storage !== undefined ? options.storage : defaultStorage();
	}

	/** Reads the live snapshot; when that fails, keeps the last snapshot or the cache, offline. */
	async load(): Promise<void> {
		const source = this.getSource();
		if (!source) {
			this.fallBack('Lists are not available on this device.');
			return;
		}
		try {
			this.accept(await source.read());
		} catch (cause) {
			this.fallBack(messageOf(cause));
		}
	}

	/** Sends one typed action with the revision it was based on. Refused while offline. */
	async mutate(action: HubListAction): Promise<HubListsSnapshot | null> {
		const current = this.snapshot;
		const source = this.getSource();
		if (this.offline || !source || !current) {
			this.error = this.offline ? OFFLINE_MESSAGE : NOT_LOADED_MESSAGE;
			return null;
		}
		try {
			const next = await source.write({ ...action, expectedRevision: current.revision });
			this.accept(next);
			return next;
		} catch (cause) {
			return this.failWrite(cause);
		}
	}

	private accept(next: HubListsSnapshot): void {
		this.snapshot = next;
		this.offline = false;
		this.error = null;
		writeCachedLists(this.storage, this.userId, next);
	}

	private fallBack(message: string): void {
		this.snapshot = this.snapshot ?? readCachedLists(this.storage, this.userId);
		this.offline = true;
		this.error = message;
	}

	private async failWrite(cause: unknown): Promise<null> {
		this.error = messageOf(cause);
		if (isConflict(cause)) {
			await this.load();
		} else if (cause instanceof TypeError) {
			this.offline = true;
		}
		return null;
	}
}

/**
 * Creates the native Lists store. It reads through the bridge source, caches every good snapshot
 * on this device, and shows that cache with `offline = true` when the bridge cannot be reached.
 */
export function createNativeListsClient(
	getSource: () => HomeListsSource | undefined,
	options: NativeListsOptions = {}
): NativeListsClient {
	const state = new NativeListsState(getSource, options);
	const actions = createHubListsActions((action) => state.mutate(action));
	return {
		get snapshot() {
			return state.snapshot;
		},
		get offline() {
			return state.offline;
		},
		get error() {
			return state.error;
		},
		load: () => state.load(),
		mutate: (action) => state.mutate(action),
		actions
	};
}

function defaultStorage(): Storage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

function messageOf(cause: unknown): string {
	return cause instanceof Error ? cause.message : String(cause);
}

function isConflict(cause: unknown): boolean {
	return typeof cause === 'object' && cause !== null && 'status' in cause && cause.status === 409;
}
