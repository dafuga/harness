// @harness-uid u_5dffuccadc
/** A loopback Tracker read that failed, ran out of time or returned an unusable status. */
export class TrackerReadError extends Error {
	override name = 'TrackerReadError';

	/** The HTTP status, when the Tracker answered with one. */
	constructor(
		message: string,
		readonly status?: number
	) {
		super(message);
	}
}
