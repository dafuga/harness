// @harness-uid u_bl6xl2h4a3
import { randomUUID } from 'node:crypto';
import { trackerManualIntakeProjection } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { trackerScheduleHold } from '../../../utils/projects-sessions/trackerScheduleHold';
import { clearedTrackerWait } from '../../../utils/projects-sessions/trackerBlockedWait';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerDependencyBlock } from '../tracker-supervisor-service/releaseTrackerDependencies.types';
import { hasLiveHandTmuxSession } from './trackerExpectedWait';
import { productionWait } from './trackerProductionHandoff';

// Re-read inside the journal transaction. A superseding block, operator pause or
// competing launch between the sweep and this write must win.
export function resumeProduction(store: TrackerPersistenceService, id: string, reason: string) {
	store.commitLocal(() => {
		const row = store.database
			.prepare(
				`SELECT i.*, ${trackerManualIntakeProjection} FROM items i
			WHERE i.id = ? AND i.deleted = 0 AND i.status = 'blocked' AND i.blocked_reason = ?
			AND i.blocked_on IS NULL AND i.blocked_approval IS NULL AND i.chief_review IS NULL
			AND (i.needs_daniel = 0 OR i.resolved = 1)`
			)
			.get(id, reason) as TrackerDependencyBlock | undefined;
		const wait = productionWait(row?.blocked_reason);
		const now = store.now();
		if (
			!row ||
			wait?.step !== 'complete' ||
			(row.kind && row.kind !== 'task') ||
			row.every ||
			trackerScheduleHold(row, now) ||
			(row.parked_until && Date.parse(row.parked_until) > now) ||
			hasLiveHandTmuxSession(store, { ...row, status: 'blocked' }, now)
		)
			return { result: undefined };
		const runs = new TrackerRunReadRepository(store.database, store.node);
		if (runs.list({ itemId: id }).some((run) => run.state !== 'finished'))
			return { result: undefined };
		const launch =
			row.auto && !runs.launchConsumed(id, row.auto, true)
				? {}
				: {
						auto: randomUUID(),
						launch_source: 'automatic',
						launch_target: row.launch_target ?? row.computer,
						launch_pick: null
					};
		const fields = {
			status: 'in_progress',
			blocked_reason: null,
			...clearedTrackerWait,
			...launch,
			'note+': 'Production review and installation confirmed for ' + wait.pr + ' ' + wait.sha
		};
		return { result: undefined, operation: { itemId: id, fields } };
	});
}
