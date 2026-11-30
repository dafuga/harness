// @harness-uid u_wlip653voz
export const githubReconciliationError = 'Tracker GitHub reconciliation failed';

export class TrackerAdapterPollError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'TrackerAdapterPollError';
	}
}

export function assertTrackerPollActive(signal: AbortSignal): void {
	if (signal.aborted) throw new TrackerAdapterPollError('Tracker adapter poll cancelled');
}

export function trackerAdapterPollFailure(error: unknown): TrackerAdapterPollError {
	const message =
		error instanceof TrackerAdapterPollError && error.message === githubReconciliationError
			? githubReconciliationError
			: 'Tracker adapter intake failed';
	return new TrackerAdapterPollError(message);
}
