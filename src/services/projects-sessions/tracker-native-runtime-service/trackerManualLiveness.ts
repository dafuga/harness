// @harness-uid u_p9manual01
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';

/** How long one signal from a hand-started session counts as proof that it is live. */
export const manualLivenessMs = 30 * 60_000;

/** Written by `tracker start` when no managed run made the call. */
export const handStartNote = 'Session started by hand on';

const signalNote = /^\s*(?:session heartbeat:|session started by hand on\b)/i;
const launchNote = /\b(?:hand|manually)[ -]launched\b/i;
const stopNote = /^\s*stopped:/i;
const watchdogNote = /^\s*(?:watchdog\b|tracker recovery\b)/i;

export type ManualLiveness =
	| { state: 'none' }
	| { state: 'live'; signalAt: number }
	| { state: 'unknown'; signalAt: number | null }
	| { state: 'stopped'; stoppedAt: number };

/**
 * Liveness of a hand-started session with no managed run since it began. Only its start, its
 * heartbeats and its first launch record count: ordinary notes and area claims never do. Silence
 * is never proof of death; only a `stopped:` note ends the session.
 */
export function manualSessionLiveness(
	item: TrackerItem,
	history: readonly TrackerListedRun[],
	now: number
): ManualLiveness {
	const { signalAt, stoppedAt } = sessionSignals(item, lastRunAt(history));
	if (stoppedAt !== null) return { state: 'stopped', stoppedAt };
	if (signalAt !== null)
		return { state: now - signalAt < manualLivenessMs ? 'live' : 'unknown', signalAt };
	// An item marked as manual that no run ever served cannot be proved dead either.
	const unserved = item.launch_source === 'manual' && !history.length;
	return unserved ? { state: 'unknown', signalAt: null } : { state: 'none' };
}

function sessionSignals(item: TrackerItem, after: number) {
	let signalAt: number | null = null;
	let stoppedAt: number | null = null;
	for (const { at, text } of item.notes_log) {
		const time = Date.parse(at);
		if (!(time > after) || watchdogNote.test(text)) continue;
		if (stopNote.test(text)) {
			if (signalAt !== null) stoppedAt = time;
			signalAt = null;
		} else if (signalNote.test(text) || (signalAt === null && launchNote.test(text))) {
			signalAt = time;
			stoppedAt = null;
		}
	}
	return { signalAt, stoppedAt };
}

function lastRunAt(history: readonly TrackerListedRun[]): number {
	return Math.max(0, ...history.map((run) => Math.max(run.queued_at ?? 0, run.started_at ?? 0)));
}
