// @harness-uid u_lvca2fwnby
import type {
	FactoryGrant,
	FactoryGrantQuery,
	FactoryGrantStore
} from './FactoryPermissionGuard.types';

/** Test consent store, scoped to an exact recipient and design permission. */
export class MemoryFactoryGrantStore implements FactoryGrantStore {
	private readonly grants = new Map<string, FactoryGrant>();

	put(grant: FactoryGrant): void {
		this.grants.set(this.key(grant), structuredClone(grant));
	}

	revoke(query: FactoryGrantQuery): void {
		this.grants.delete(this.key(query));
	}

	async read(query: FactoryGrantQuery): Promise<FactoryGrant | undefined> {
		return structuredClone(this.grants.get(this.key(query)));
	}

	private key(query: FactoryGrantQuery): string {
		const { app, environment, actsFor, factory, action, scope, target } = query;
		return JSON.stringify([app, environment, actsFor, factory, action, scope, target]);
	}
}
