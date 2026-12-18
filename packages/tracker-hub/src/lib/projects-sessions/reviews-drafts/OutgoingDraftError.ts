/** Structured domain error carrying an HTTP status code for draft routes. */
export class OutgoingDraftError extends Error {
	readonly status: number;

	constructor(message: string, status = 400) {
		super(message);
		this.name = 'OutgoingDraftError';
		this.status = status;
	}
}
