import type { DatabaseFactories } from '../../../../../engine/src/lib/development-tooling/recordEvents';

export const registeredRecordFactories = ['HomeServerFactory'] as const;
// Home's account refresh operation. A queued row may belong to
// another request, so derive the account from the stored record key.
export function recordFactories(notify: (account: string) => Promise<void>) {
	return {
		async HomeServerFactory({ record, collection }) {
			const parts = record.split('/');
			if (parts.length !== 3 || parts[0] !== collection || !parts[1])
				throw Error('Invalid account record');
			await notify(decodeURIComponent(parts[1]));
		}
	} satisfies Record<(typeof registeredRecordFactories)[number], DatabaseFactories[string]>;
}
