// @harness-uid u_hl52errabc
/** Domain error for invalid list operations, missing records, and agent permission refusals. */
export class HubListPermissionError extends Error {
	constructor(
		readonly code: 'agent-forbidden' | 'not-found' | 'invalid-input',
		message: string
	) {
		super(message);
		this.name = 'HubListPermissionError';
	}
}
