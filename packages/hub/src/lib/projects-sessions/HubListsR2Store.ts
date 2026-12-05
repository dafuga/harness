// @harness-uid u_lstecgbvmg
import { applyHubListAction } from '$reports/lib/projects-sessions/hub-home/hubListsReducer';
import type {
	HubListAction,
	HubListsSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubLists.types';
import { ringAccount } from '../../routes/api/sync/syncAccount';
import { HubListsStoreError, toHubListsStoreError } from './HubListsStoreError';
import type { HubListsR2StoreOptions, HubListsStorePort } from './hubListsStore.types';

/** Each owner's live lists are one private JSON object, so owners never share a key. */
export const listsKey = (ownerId: string) => `lists/owner/${encodeURIComponent(ownerId)}.json`;

/** Live persistence for Hub Lists in R2, with optimistic revision checks and an ACCOUNT_SYNC ring. */
export class HubListsR2Store implements HubListsStorePort {
	private readonly bucket: HubListsR2StoreOptions['bucket'];
	private readonly accounts: DurableObjectNamespace | null;
	private readonly now: () => number;

	constructor(options: HubListsR2StoreOptions) {
		this.bucket = options.bucket;
		this.accounts = options.accounts ?? null;
		this.now = options.now ?? (() => Date.now());
	}

	async read(ownerId: string): Promise<HubListsSnapshot> {
		return this.load(ownerId);
	}

	async mutate(
		ownerId: string,
		action: HubListAction,
		expectedRevision?: number
	): Promise<HubListsSnapshot> {
		const current = await this.load(ownerId);
		if (expectedRevision !== undefined && expectedRevision !== current.revision)
			throw new HubListsStoreError(
				'revision-conflict',
				`Expected revision ${expectedRevision}, store is at ${current.revision}`
			);
		const next = this.apply(current, action, ownerId);
		await this.save(ownerId, next);
		await ringAccount(this.accounts, ownerId, 'home').catch(() => undefined);
		return next;
	}

	private apply(current: HubListsSnapshot, action: HubListAction, ownerId: string) {
		try {
			return applyHubListAction(current, action, {
				nowIso: new Date(this.now()).toISOString(),
				ownerId,
				idFactory: () => crypto.randomUUID()
			});
		} catch (cause) {
			throw toHubListsStoreError(cause);
		}
	}

	private async load(ownerId: string): Promise<HubListsSnapshot> {
		const stored = await this.bucket.get(listsKey(ownerId)).catch(() => {
			throw new HubListsStoreError('storage-unavailable', 'Lists storage read failed');
		});
		if (!stored) return this.emptySnapshot();
		return parseSnapshot(await stored.text());
	}

	private async save(ownerId: string, snapshot: HubListsSnapshot): Promise<void> {
		await this.bucket
			.put(listsKey(ownerId), JSON.stringify(snapshot), {
				httpMetadata: { contentType: 'application/json' }
			})
			.catch(() => {
				throw new HubListsStoreError('storage-unavailable', 'Lists storage write failed');
			});
	}

	private emptySnapshot(): HubListsSnapshot {
		return {
			mock: false,
			revision: 0,
			nowIso: new Date(this.now()).toISOString(),
			lists: [],
			receipts: []
		};
	}
}

function parseSnapshot(raw: string): HubListsSnapshot {
	try {
		const parsed = JSON.parse(raw) as HubListsSnapshot;
		if (!Array.isArray(parsed.lists) || !Array.isArray(parsed.receipts)) throw new Error('shape');
		return parsed;
	} catch {
		throw new HubListsStoreError('storage-unavailable', 'Stored lists are unreadable');
	}
}
