// @harness-uid u_hl52storet
import type {
	HubListAction,
	HubListsSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubLists.types';

export { HubListsStoreError } from './HubListsStoreError';

export type HubListsStoreErrorKind =
	| 'not-found'
	| 'revision-conflict'
	| 'agent-forbidden'
	| 'invalid-input'
	| 'storage-unavailable';

/** Persistence port for Hub Lists. The mock store and the R2 store both implement it. */
export interface HubListsStorePort {
	read(ownerId: string): Promise<HubListsSnapshot>;
	mutate(
		ownerId: string,
		action: HubListAction,
		expectedRevision?: number
	): Promise<HubListsSnapshot>;
}

export interface HubListsMockStoreOptions {
	ownerId?: string;
	nowIso?: string;
	onLog?: (line: string) => void;
	/** Tripwire for a caller that tries to wire a live adapter. The store never calls it itself. */
	onRealCall?: (kind: string) => void;
}

export interface HubListsR2StoreOptions {
	bucket: Pick<R2Bucket, 'get' | 'put'>;
	accounts?: DurableObjectNamespace | null;
	now?: () => number;
}
