// @harness-uid u_nlcltyp2ab
import type {
	HubListAction,
	HubListsActions,
	HubListsSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubLists.types';

export type { HomeListsSource } from '$reports/lib/projects-sessions/hub-home/hubLists.types';

/** The reactive Lists store that the native Mac and iPhone screens render from. */
export interface NativeListsClient {
	readonly snapshot: HubListsSnapshot | null;
	readonly offline: boolean;
	readonly error: string | null;
	load(): Promise<void>;
	mutate(action: HubListAction): Promise<HubListsSnapshot | null>;
	actions: HubListsActions;
}

/** Owner scope for the offline cache. `storage: null` disables the cache entirely. */
export interface NativeListsOptions {
	userId?: string;
	storage?: Storage | null;
}
