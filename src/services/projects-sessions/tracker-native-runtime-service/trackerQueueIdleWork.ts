// @harness-uid u_bl6xl2h4a3
import { randomUUID } from 'node:crypto';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import type { TrackerDispatcherService } from '../../agents-providers/TrackerDispatcherService';
import { finalReportHold } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import { watchdogManualPrefix } from '../WatchdogPaneService';
import type { WatchdogScan } from '../WatchdogPaneService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerSessionItemPrefix } from '../tracker-local-api-service/trackerLocalItemMutation';
import { resolveManualLiveness } from './trackerManualPresenceState';
import { recordWatchdogAlert, retainLaunchAlerts } from './trackerHostWatchdogAlerts';

export const requestGrace = 60_000;
const idleWorkAlert = 'idle-work-unassigned';

export async function queueIdleWork(
	store: TrackerPersistenceService,
	{
		rows,
		snapshot,
		dispatch,
		minutes
	}: {
		rows: readonly TrackerItem[];
		snapshot: WatchdogScan;
		dispatch: TrackerDispatcherService;
		minutes: number;
	},
	signal: AbortSignal
) {
	const { now } = snapshot;
	const unchangedSince = now - minutes * requestGrace;
	const runs = new TrackerRunReadRepository(store.database, store.node);
	const active = new Set<string>();
	for (const item of rows) {
		signal.throwIfAborted();
		if (!untouchedTask(item, unchangedSince) || attachedWork(store, item, snapshot)) continue;
		if (existingWork(item, runs, now)) continue;
		const result = await dispatch.request(item.id, {
			source: 'automatic',
			token: randomUUID(),
			unchangedSince
		});
		if (result.status !== 'held' || !/computer|repository|workdir/i.test(result.reason)) continue;
		const key = `${item.id}:${idleWorkAlert}`;
		active.add(key);
		recordWatchdogAlert(
			store,
			{
				itemId: item.id,
				key,
				kind: idleWorkAlert,
				identity: item.updated_at ?? item.id,
				reason: `Idle task could not be placed: ${result.reason}. Chief of Staff, please assign a computer or resolve its launch route.`,
				localOnly: true
			},
			now
		);
	}
	retainLaunchAlerts(store, idleWorkAlert, active);
}

function existingWork(item: TrackerItem, runs: TrackerRunReadRepository, now: number) {
	const history = runs.list({ itemId: item.id });
	if (openHandSession(item, history, now)) return true;
	if (item.auto && !history.some((run) => run.auto_token === item.auto)) return true;
	const latest = history.at(-1);
	if (latest && finalReportHold(latest, Date.parse(item.answered_at ?? '') || 0)) return true;
	// The dropped-session policy already owns recovery after a started attempt.
	return item.status === 'in_progress' && history.some((run) => run.started_at != null);
}

/** A quiet hand-started session is not an ended one. */
function openHandSession(
	item: TrackerItem,
	history: Parameters<typeof resolveManualLiveness>[1],
	now: number
) {
	const { state } = resolveManualLiveness(item, history, now);
	return item.status === 'in_progress' && (state === 'live' || state === 'unknown');
}

function untouchedTask(item: TrackerItem, cutoff: number): boolean {
	return (
		item.kind === 'task' &&
		!item.recurring &&
		!item.schedule_off &&
		(item.status === 'open' || item.status === 'in_progress') &&
		!isTrackerAwaitingAnswer(item) &&
		Date.parse(item.updated_at ?? '') <= cutoff
	);
}

function attachedWork(store: TrackerPersistenceService, item: TrackerItem, snapshot: WatchdogScan) {
	return snapshot.panes.some(({ live, name }) => {
		if (!live) return false;
		const [, prefix, runId] = /^auto-([a-z0-9]{6,10})(?:-r([1-9][0-9]*))?$/.exec(name) ?? [];
		const owner = prefix ?? watchdogManualPrefix(name);
		if (owner && item.id.startsWith(owner)) return true;
		return Boolean(runId && store.getMeta(`${trackerSessionItemPrefix}${runId}:${item.id}`));
	});
}
