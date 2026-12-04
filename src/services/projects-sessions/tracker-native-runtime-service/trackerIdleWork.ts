// @harness-uid u_bl6xl2h4a3
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import type { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { watchdogManualPrefix } from '../WatchdogPaneService';
import type { WatchdogScan } from '../WatchdogPaneService.types';
import { trackerSessionItemPrefix } from '../tracker-local-api-service/trackerLocalItemMutation';
import { finalReportHold } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

/** Work already owned by a pending auto launch, a final-report hold or a started attempt. */
export function existingWork(item: TrackerItem, runs: TrackerRunReadRepository) {
	const history = runs.list({ itemId: item.id });
	if (item.auto && !history.some((run) => run.auto_token === item.auto)) return true;
	const latest = history.at(-1);
	if (latest && finalReportHold(latest, Date.parse(item.answered_at ?? '') || 0)) return true;
	// The dropped-session policy already owns recovery after a started attempt.
	return item.status === 'in_progress' && history.some((run) => run.started_at != null);
}

export function untouchedTask(item: TrackerItem, cutoff: number): boolean {
	return (
		item.kind === 'task' &&
		!item.recurring &&
		!item.schedule_off &&
		(item.status === 'open' || item.status === 'in_progress') &&
		!isTrackerAwaitingAnswer(item) &&
		Date.parse(item.updated_at ?? '') <= cutoff
	);
}

export function attachedWork(
	store: TrackerPersistenceService,
	item: TrackerItem,
	snapshot: WatchdogScan
) {
	return snapshot.panes.some(({ live, name }) => {
		if (!live) return false;
		const [, prefix, runId] = /^auto-([a-z0-9]{6,10})(?:-r([1-9][0-9]*))?$/.exec(name) ?? [];
		const owner = prefix ?? watchdogManualPrefix(name);
		if (owner && item.id.startsWith(owner)) return true;
		return Boolean(runId && store.getMeta(`${trackerSessionItemPrefix}${runId}:${item.id}`));
	});
}
