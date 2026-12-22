import type { DatabaseFactories } from '../../../../../engine/src/recordEvents';
import { ringAccount } from '../sync/syncAccount';

// Home's existing best-effort refresh operation. A queued row may belong to
// another request, so derive the account from the stored record key.
export function recordFactories(accounts?: DurableObjectNamespace | null) {
	return {
		async HomeServerFactory({ record, collection }) {
			const parts = record.split('/');
			if (parts.length !== 3 || parts[0] !== collection || !parts[1])
				throw Error('Invalid account record');
			await ringAccount(accounts, decodeURIComponent(parts[1]), 'home');
		}
	} satisfies DatabaseFactories;
}
