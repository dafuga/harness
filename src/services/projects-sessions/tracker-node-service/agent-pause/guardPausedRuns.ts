// @harness-uid u_gvqtr5mdwv
import type { TrackerWatchdogPort } from '../../tracker-native-runtime-service/trackerWatchdogPort.types';
import type { TrackerSpokeStore } from '../../TrackerSpokeSyncService.types';
import { isPausedSession } from './pausedRuns';

/** The last gate before tmux: nothing is typed into a paused session, and it is never closed. */
export function guardPausedRuns(
	port: TrackerWatchdogPort,
	store: Pick<TrackerSpokeStore, 'getMeta' | 'writeMeta'>
): TrackerWatchdogPort {
	const { nudge, deliver, close, recoverIdleDraft } = port;
	const paused = (name: string) => isPausedSession(store, name);
	return {
		...port,
		nudge: async (input, signal) => !paused(input.pane.name) && nudge(input, signal),
		...(deliver && {
			deliver: async (input, signal) => (paused(input.session) ? 'busy' : deliver(input, signal))
		}),
		...(close && {
			close: async (input, signal) => !paused(input.pane.name) && close(input, signal)
		}),
		...(recoverIdleDraft && {
			recoverIdleDraft: async (pane, signal) => !paused(pane.name) && recoverIdleDraft(pane, signal)
		})
	};
}
