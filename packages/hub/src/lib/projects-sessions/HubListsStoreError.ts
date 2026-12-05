// @harness-uid u_hl52storer
import { HubListPermissionError } from '$reports/lib/projects-sessions/hub-home/HubListPermissionError';
import type { HubListsStoreErrorKind } from './hubListsStore.types';

/** One error class for the Hub Lists store. `kind` maps to HTTP status codes. */
export class HubListsStoreError extends Error {
	constructor(
		readonly kind: HubListsStoreErrorKind,
		message: string
	) {
		super(message);
		this.name = 'HubListsStoreError';
	}
}

/** Turns a reducer permission or lookup failure into a store error; other causes pass through. */
export function toHubListsStoreError(cause: unknown): unknown {
	if (cause instanceof HubListPermissionError)
		return new HubListsStoreError(cause.code, cause.message);
	return cause;
}
