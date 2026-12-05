// @harness-uid u_hl52mockst
import { applyHubListAction } from '$reports/lib/projects-sessions/hub-home/hubListsReducer';
import type {
	HubListAction,
	HubListsSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubLists.types';
import { createListsMockFixture, LISTS_MOCK_NOW_ISO } from './listsMockFixtures';
import { HubListsStoreError, toHubListsStoreError } from './HubListsStoreError';
import type { HubListsMockStoreOptions, HubListsStorePort } from './hubListsStore.types';

/**
 * In-memory Hub Lists store for mock mode. It holds one owner's fixture state, applies the
 * shared pure reducer, and makes no network call. Every line it writes starts with [MOCK].
 */
export class HubListsMockStore implements HubListsStorePort {
	private readonly ownerId: string;
	private readonly nowIso: string;
	private readonly onLog: (line: string) => void;
	private snapshot: HubListsSnapshot;
	private sequence = 0;

	constructor(options: HubListsMockStoreOptions = {}) {
		this.ownerId = options.ownerId ?? 'owner';
		this.nowIso = options.nowIso ?? LISTS_MOCK_NOW_ISO;
		this.onLog = options.onLog ?? (() => undefined);
		this.snapshot = { ...createListsMockFixture(this.ownerId), nowIso: this.nowIso };
	}

	async read(ownerId: string): Promise<HubListsSnapshot> {
		this.assertOwner(ownerId);
		return structuredClone(this.snapshot);
	}

	async mutate(
		ownerId: string,
		action: HubListAction,
		expectedRevision?: number
	): Promise<HubListsSnapshot> {
		this.assertOwner(ownerId);
		if (expectedRevision !== undefined && expectedRevision !== this.snapshot.revision)
			throw new HubListsStoreError(
				'revision-conflict',
				`Expected revision ${expectedRevision}, store is at ${this.snapshot.revision}`
			);
		this.snapshot = this.apply(action);
		this.onLog(`[MOCK] ${action.action} -> revision ${this.snapshot.revision}`);
		return structuredClone(this.snapshot);
	}

	/** Fake agent adds two items to a list it is allowed on, which leaves an Undo receipt. */
	async triggerFakeAgentAdd(
		listId = 'groceries',
		agentId = 'family',
		agentName = 'Family'
	): Promise<HubListsSnapshot> {
		return this.mutate(this.ownerId, {
			action: 'agent-add-items',
			listId,
			agentId,
			agentName,
			texts: ['Birthday candles', 'Lemons']
		});
	}

	private apply(action: HubListAction): HubListsSnapshot {
		try {
			return applyHubListAction(this.snapshot, action, {
				nowIso: this.nowIso,
				ownerId: this.ownerId,
				idFactory: () => `mock-${++this.sequence}`
			});
		} catch (cause) {
			throw toHubListsStoreError(cause);
		}
	}

	private assertOwner(ownerId: string): void {
		if (ownerId !== this.ownerId)
			throw new HubListsStoreError('not-found', 'No lists for this owner in mock mode');
	}
}
