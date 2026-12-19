// @harness-uid u_bl6xl2h4a3
import { liveLaunchRun } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchCommit';
import type { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

export const abandonedRunAlertKind = 'abandoned-run';

// Leave time for normal relaunch and for the next receipt sync and watchdog tick.
const recoveryGrace = 5 * 60_000;

/** Identify abandoned work that still needs Chief of Staff attention. */
export function overdueAbandonedRuns(
	store: TrackerPersistenceService,
	runs: TrackerRunReadRepository,
	now: number
) {
	return abandonedItems(store).flatMap(({ id }) => {
		const history = runs.list({ itemId: id });
		if (history.some((run) => run.started_at != null && liveLaunchRun(run, store.node, now)))
			return [];
		const latest = history
			.filter((run) => run.started_at != null || run.outcome === 'abandoned')
			.at(-1);
		if (
			latest?.state !== 'finished' ||
			latest.outcome !== 'abandoned' ||
			latest.failure_reason === 'stopped by operator' ||
			latest.failure_reason === 'launch cancelled before startup' ||
			latest.ended_at == null ||
			now - latest.ended_at < recoveryGrace
		)
			return [];
		return [
			{
				id,
				computer: latest.node,
				clock: `${latest.node}:${latest.id}:${latest.ended_at}`,
				kind: abandonedRunAlertKind,
				reason: `Run #${latest.id} on ${latest.node} was abandoned and no replacement has started. Chief of Staff, please check its launch.`
			}
		];
	});
}

function abandonedItems({ database }: TrackerPersistenceService) {
	const present = database.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?");
	const tables = ['runs', 'remote_runs'].filter((table) => present.get(table));
	if (!tables.length) return [];
	const receipts = tables.map(
		(table) => `EXISTS (SELECT 1 FROM ${table} WHERE item_id = item.id AND outcome = 'abandoned')`
	);
	return database
		.prepare(
			`SELECT item.id FROM items item
		WHERE item.deleted = 0 AND item.title IS NOT NULL
		AND item.status IN ('open','in_progress') AND coalesce(item.kind,'task') = 'task'
		AND (item.needs_daniel = 0 OR item.resolved = 1) AND item.chief_review IS NULL
		AND (${receipts.join(' OR ')})`
		)
		.all() as { id: string }[];
}
