// @harness-uid u_7763mfxmkn
import type { TrackerWireValue } from './TrackerHubSyncService.types';
import type { TrackerPersistenceService } from './TrackerPersistenceService';
import type { TrackerSpokeOptions, TrackerSpokeRequest } from './TrackerSpokeSyncService.types';

export interface TrackerSpokeLoopOptions extends Omit<
	TrackerSpokeOptions,
	'store' | 'transport' | 'onPushAcknowledged'
> {
	store: TrackerSpokeOptions['store'] &
		Pick<TrackerPersistenceService, 'subscribe' | 'countOpsSince'>;
	transport(request: TrackerSpokeRequest, signal: AbortSignal): Promise<unknown>;
	interruptPull?(): void;
	pushIntervalMs?: number;
	endpoint?: URL;
	now?: () => number;
	onError?(direction: 'push' | 'pull', error: unknown): void;
	/** `signal` ends with the link, for work that outlives the call. */
	onDuePolicy?(policy: TrackerWireValue, signal: AbortSignal): void;
}

export interface TrackerSpokeStatus {
	connected: boolean;
	lastPullOk: string | null;
	lastPushOk: string | null;
	lastError: string | null;
}
