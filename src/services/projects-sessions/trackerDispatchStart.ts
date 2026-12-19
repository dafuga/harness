// @harness-uid u_4rnjtzp6cn
import { launchCompletionInstructions, trackerStartError } from './trackerStartError';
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
		const expired = new Promise<ReturnType<typeof trackerStartError>>((resolve) => {
			timer = setTimeout(() => {
				resolve(trackerStartError('Tracker host startup timed out'));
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
		return trackerStartError(error instanceof Error ? error.message : String(error));
	} finally {
		clearTimeout(timer);
		signal.throwIfAborted();
	}
}
