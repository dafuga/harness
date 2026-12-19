// @harness-uid u_bl6xl2h4a3
import { createHash } from 'node:crypto';
import type { WatchdogPane } from '../WatchdogPaneService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { handoffKey } from './trackerHandoffTarget';
import type { TrackerPaneResume } from './trackerContextResume.types';

export function readPaneResume(
	store: TrackerPersistenceService,
	pane: WatchdogPane
): TrackerPaneResume | undefined {
	const value = store.getMeta(paneKey('resume', pane));
	return value ? (JSON.parse(value) as TrackerPaneResume) : undefined;
}

export function writePaneResume(
	store: TrackerPersistenceService,
	pane: WatchdogPane,
	state?: TrackerPaneResume
): void {
	store.writeMeta({ [paneKey('resume', pane)]: state ? JSON.stringify(state) : '' });
}

/**
 * Start a new conversation in the same attempt: notes and context readings from before the clear
 * belong to the old one and must not hand it off again.
 */
export function markPaneCleared(
	store: TrackerPersistenceService,
	pane: WatchdogPane,
	state: TrackerPaneResume
): void {
	store.database
		.prepare('UPDATE runs SET resumed_at = max(?, coalesce(resumed_at, 0) + 1) WHERE id = ?')
		.run(state.at, state.runId);
	store.writeMeta({
		[paneKey('cleared', pane)]: String(state.at),
		[handoffKey(pane)]: ''
	});
	writePaneResume(store, pane, state);
}

/** Tell the context sampler which of a pane's conversations is the current one. */
export function withClearedContext(
	store: TrackerPersistenceService,
	panes: readonly WatchdogPane[]
): WatchdogPane[] {
	return panes.map((pane) => {
		const cleared = Number(store.getMeta(paneKey('cleared', pane)));
		return cleared ? { ...pane, contextSince: cleared } : pane;
	});
}

function paneKey(kind: 'resume' | 'cleared', { key }: WatchdogPane) {
	return `tracker_watchdog_${kind}:` + createHash('sha256').update(key).digest('hex');
}
