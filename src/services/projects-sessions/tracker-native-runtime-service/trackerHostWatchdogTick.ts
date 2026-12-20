import type { WatchdogTickDependencies } from './trackerHostWatchdogTick.types';

/** Run one watchdog scan cycle, keeping alert checks, answer delivery, and messages isolated. */
export function createWatchdogTick(deps: WatchdogTickDependencies) {
	return async (signal: AbortSignal) => {
		try {
			try {
				if (deps.hasTranscriptRoots) await deps.scanTranscripts(signal);
				const updated = await deps.pollSessions(signal);
				if (updated) deps.onSessions(updated);
				await deps.relayCheck?.(signal);
			} finally {
				// A broken pane scan must not also silence the alerts or the stuck-delivery ask.
				const launchAlert = deps.chiefOfStaff && deps.watchLaunchRequests(deps.canLaunch());
				if (deps.chiefOfStaff && !signal.aborted) await deps.runCos(signal, launchAlert);
			}
		} finally {
			// Answer delivery checks its own pane, even if the wider watchdog scan fails.
			if (!signal.aborted) await deps.deliverAnswers(signal);
		}
		// Last, so a pane that cannot be typed into never holds back the checks above.
		await deps.deliverMessages(signal);
	};
}
