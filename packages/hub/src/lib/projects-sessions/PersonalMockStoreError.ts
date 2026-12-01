// @harness-uid u_mmrfqp32b5
/** One error class for the personal mock store. `kind` maps to HTTP status codes. */
export class PersonalMockStoreError extends Error {
	constructor(
		readonly kind: 'not-found' | 'revision-conflict',
		message: string
	) {
		super(message);
		this.name = 'PersonalMockStoreError';
	}
}
