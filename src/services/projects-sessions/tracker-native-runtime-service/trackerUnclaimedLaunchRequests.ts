// @harness-uid u_bl6xl2h4a3
import { trackerManualIntakeProjection } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { dispatchLaunchSource } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchItemFields';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import { trackerScheduleHold } from '../../../utils/projects-sessions/trackerScheduleHold';
import type { TrackerItemRow } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { canonicalNode } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

const requestGrace = 60_000;

export function unclaimedLaunchRequests(store: TrackerPersistenceService, now: number) {
	const rows = store.database
		.prepare(
			`SELECT i.*, ${dispatchLaunchSource} AS source, ${trackerManualIntakeProjection},
			CASE WHEN auto IS NOT NULL THEN json_extract(clocks, '$.auto') ELSE json_extract(clocks, '$.due') END AS clock,
			coalesce(nullif(launch_target,'auto'),nullif(computer,'auto'),created_by,?) AS target
		FROM items i WHERE deleted = 0 AND title IS NOT NULL AND (
			auto IS NOT NULL OR (priority = 'urgent' AND adapter_due_owner IS NOT NULL AND due IS NOT NULL)
		)
		AND status IN ('open','in_progress') AND coalesce(kind, 'task') = 'task'
		AND (needs_daniel = 0 OR resolved = 1) AND chief_review IS NULL`
		)
		.all(store.node) as (TrackerItemRow & {
		auto: string;
		clock: string | null;
		target: string;
		source: string;
		priority: string | null;
	})[];
	return rows.flatMap((row) => {
		const { id, auto, clock, target, source, priority, due } = row;
		if (source !== 'manual' && trackerScheduleHold(row, now)) return [];
		const at = trackerClockMilliseconds(clock ?? '');
		return clock && at && (auto || Date.parse(due ?? '') <= now) && now - at >= requestGrace
			? [{ id, auto, clock, source, priority, age: now - at, computer: canonicalNode(target, {}) }]
			: [];
	});
}
