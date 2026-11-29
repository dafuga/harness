// @harness-uid u_bl6xl2h4a3
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { canonicalNode } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import { readTrackerMachineWait } from '../../../utils/projects-sessions/trackerMachineWait';

export function trackerMachineWaitRows(db: SqliteDatabase, id?: string) {
	const rows = db
		.prepare(
			`
		SELECT id, machine_wait, json_extract(clocks, '$.machine_wait') AS version
		FROM items
		WHERE status = 'blocked' AND deleted = 0 AND machine_wait IS NOT NULL
		AND json_extract(clocks, '$.status') = json_extract(clocks, '$.machine_wait')
		AND json_extract(clocks, '$.blocked_reason') = json_extract(clocks, '$.machine_wait')
		AND next_step IS NULL AND chief_review IS NULL
		AND (coalesce(needs_daniel, 0) = 0 OR resolved = 1)
		AND coalesce(json_extract(clocks, '$.owner'), '') <= json_extract(clocks, '$.machine_wait')
		AND coalesce(json_extract(clocks, '$.project'), '') <= json_extract(clocks, '$.machine_wait')
		AND coalesce(json_extract(clocks, '$.repo'), '') <= json_extract(clocks, '$.machine_wait')
		AND coalesce(json_extract(clocks, '$.computer'), '') <= json_extract(clocks, '$.machine_wait')
		AND (? IS NULL OR id = ?) ORDER BY id
	`
		)
		.all(id ?? null, id ?? null) as { id: string; machine_wait: string; version: string }[];
	return rows.flatMap(({ id, machine_wait, version }) => {
		const wait = readTrackerMachineWait(machine_wait);
		const recordedAt = trackerClockMilliseconds(version);
		return wait && recordedAt
			? [
					{
						id,
						version,
						recordedAt,
						wait: {
							...wait,
							launchHost: canonicalNode(wait.launchHost, {}),
							prerequisites: wait.prerequisites.map((condition) => ({
								...condition,
								host: canonicalNode(condition.host, {})
							}))
						}
					}
				]
			: [];
	});
}

export type TrackerMachineWaitRow = ReturnType<typeof trackerMachineWaitRows>[number];
