// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';

/** How long one signal from a hand-started session counts as proof that it is live. */
export const manualLivenessMs = 30 * 60_000;

/** Written by `tracker start` when no managed run made the call. */
export const handStartNote = 'Session started by hand on';

const signalNote = /^\s*(?:session heartbeat:|session started by hand on\b)/i;
// A launch record opens with the launch; a note that only mentions one is ordinary.
export const launchNote =
	/^\s*(?:(?:cos|chief of staff|daniel)[:,]?\s+){0,2}(?:session\s+)?(?:hand|manually)[ -]launched\b/i;
const stopNote = /^\s*stopped:/i;
export const watchdogNote = /^\s*(?:watchdog\b|tracker recovery\b)/i;

export type ManualLiveness =
	| { state: 'none' }
	| { state: 'live'; signalAt: number }
	| { state: 'unknown'; signalAt: number }
	| { state: 'stopped'; stoppedAt: number };

/**
 * The same liveness reading over plain timestamped notes, for callers that hold only stored
 * rows. Notes must be oldest first; the final signal decides, exactly as for a full item.
 */
export function manualLivenessFromNotes(
	notes: readonly { at: number; text: string }[],
	now: number
): ManualLiveness {
	const { signalAt, stoppedAt } = sessionSignals(
		notes.map(({ at, text }) => ({ at: new Date(at).toISOString(), text })),
		0
	);
	if (stoppedAt !== null) return { state: 'stopped', stoppedAt };
	if (signalAt === null) return { state: 'none' };
	const current = Math.abs(now - signalAt) < manualLivenessMs;
	return { state: current ? 'live' : 'unknown', signalAt };
}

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
	const { signalAt, stoppedAt } = sessionSignals(item.notes_log, lastRunAt(history));
	if (stoppedAt !== null) return { state: 'stopped', stoppedAt };
	if (signalAt === null) return { state: 'none' };
	// A signal far ahead of this clock proves nothing, so it is neither live nor ended.
	const current = Math.abs(now - signalAt) < manualLivenessMs;
	return { state: current ? 'live' : 'unknown', signalAt };
}

function sessionSignals(notes: readonly { at: string; text: string }[], after: number) {
	let signalAt: number | null = null;
	let stoppedAt: number | null = null;
	for (const { at, text } of notes) {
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
	const times = history.flatMap((run) => [run.queued_at, run.started_at, run.ended_at]);
	return Math.max(0, ...times.map((time) => time ?? 0));
}
