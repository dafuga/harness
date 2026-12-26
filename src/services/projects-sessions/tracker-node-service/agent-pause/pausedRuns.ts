// @harness-uid u_gvqtr5mdwv
import type { WatchdogScan } from '../../WatchdogPaneService.types';
import type { PauseMark, PauseStore } from './agentPause.types';

const metaKey = 'tracker_paused_runs';
const stallKey = 'tracker_run_stalls';
/** A pause or resume cut short by a restart must not freeze its run for ever. */
const pausingLimit = 10 * 60_000;

export function pausedRuns(store: PauseStore, now = Date.now()): Record<string, PauseMark> {
	const stored = JSON.parse(store.getMeta(metaKey) ?? '{}') as Record<string, PauseMark>;
	return Object.fromEntries(
		Object.entries(stored).filter(
			([, mark]) => mark.phase === 'paused' || now - mark.at < pausingLimit
		)
	);
}

export function markPausedRun(store: PauseStore, id: number, mark?: PauseMark): void {
	const runs = pausedRuns(store);
	if (mark) runs[id] = mark;
	else delete runs[id];
	store.writeMeta({ [metaKey]: JSON.stringify(runs) });
}

export function isPausedRun(store: PauseStore, id: number): boolean {
	return Boolean(pausedRuns(store)[id]);
}

export function isPausedSession(store: PauseStore, session: string): boolean {
	return Object.values(pausedRuns(store)).some(({ tmux }) => tmux === session);
}

/** A run that ended while paused leaves no mark behind to hold back its item later. */
export function forgetEndedRuns(store: PauseStore, active: ReadonlySet<number>): void {
	for (const id of Object.keys(pausedRuns(store)).map(Number))
		if (!active.has(id)) markPausedRun(store, id);
}

/** A paused run that lost its session is left alone, never relaunched. */
export function unpausedIssues<Issue extends { item_id: string }>(
	store: PauseStore,
	issues: readonly Issue[]
): Issue[] {
	const items = new Set(Object.values(pausedRuns(store)).map(({ itemId }) => itemId));
	return issues.filter(({ item_id }) => !items.has(item_id));
}

/** A paused session that is gone ends no run, so nothing starts a new one in its place. */
export function pausedHostEvent<Event extends { type: string; session?: unknown }>(
	store: PauseStore,
	{ id, done }: { id: number; done: boolean },
	event: Event | undefined
): Event | undefined {
	if (done || !isPausedRun(store, id)) return event;
	const ended = event?.session === 'lost' || event?.session === 'exited';
	return event?.type === 'monitor' && ended ? undefined : event;
}

/** The scan without paused runs and their panes, so no watcher acts on them. */
export function awakeScan<Scan extends WatchdogScan>(store: PauseStore, scan: Scan): Scan {
	const paused = pausedRuns(store);
	const names = new Set(Object.values(paused).map(({ tmux }) => tmux));
	if (!names.size) return scan;
	return {
		...scan,
		panes: scan.panes.filter(({ name }) => !names.has(name)),
		runs: scan.runs.filter(({ id }) => !paused[String(id)])
	};
}

/** A resumed run starts a new quiet period: the time it was paused is not a stall. */
export function restartStallClock(store: PauseStore, id: number, at: number): void {
	const saved = JSON.parse(store.getMeta(stallKey) ?? '{}') as Record<string, unknown>;
	store.writeMeta({ [stallKey]: JSON.stringify({ ...saved, [id]: { at } }) });
}
