// @harness-uid u_4rnjtzp6cn
import {
	launchCompletionInstructions,
	trackerStartTimeoutError,
	trackerThrownStartError
} from './trackerStartError';
import type {
	TrackerDispatchRunner,
	TrackerReservedStart
} from './TrackerDispatchSchedulerService.types';

const hostStartTimeout = 60_000;

export async function startReservedRun(
	runner: TrackerDispatchRunner,
	reservation: TrackerReservedStart,
	signal: AbortSignal
) {
	signal.throwIfAborted();
	const deadline = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const expired = new Promise<ReturnType<typeof trackerStartTimeoutError>>((resolve) => {
			timer = setTimeout(() => {
				resolve(trackerStartTimeoutError());
				deadline.abort();
			}, hostStartTimeout);
		});
		// Keep the reservation eligible for adoption if the host publishes evidence after timeout.
		return await Promise.race([
			runner.start(
				reservation,
				AbortSignal.any([signal, deadline.signal]),
				launchCompletionInstructions(reservation.run.item_id)
			),
			expired
		]);
	} catch (error) {
		// The host might have started the session before losing its reply.
		return trackerThrownStartError(error instanceof Error ? error : String(error));
	} finally {
		clearTimeout(timer);
		signal.throwIfAborted();
	}
}
