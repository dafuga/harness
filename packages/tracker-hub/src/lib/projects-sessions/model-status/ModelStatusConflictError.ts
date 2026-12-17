/** A version, timestamp, or fencing conflict that preserves the last good model-status record. */
export class ModelStatusConflictError extends Error {
	constructor(message: string) {
		super(message);
	}
}
