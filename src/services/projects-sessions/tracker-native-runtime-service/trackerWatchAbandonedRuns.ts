// @harness-uid u_bl6xl2h4a3
import {
	extractTrackerHostDiagnostic,
	formatTrackerHostDiagnostic
} from '../../../adapters/projects-sessions/tracker-host-process-adapter/trackerHostDiagnostic';
import { liveLaunchRun } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchCommit';
import { trackerManualIntakeProjection } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import { redactSecrets } from '../../../utils/agents-providers/redactSecrets';
import { trackerScheduleHold } from '../../../utils/projects-sessions/trackerScheduleHold';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { hasLiveHandTmuxSession } from './trackerExpectedWait';
import { trackerProviderHold } from './trackerProviderHolds';
import type { AbandonedItemRow } from './trackerWatchAbandonedRuns.types';

export const abandonedRunAlertKind = 'abandoned-run';

// Leave time for normal relaunch and for the next receipt sync and watchdog tick.
const recoveryGrace = 5 * 60_000;
const exhaustedPrefix = 'auto-launch gave up after ';

/** Identify abandoned or retry-exhausted work that still needs Chief of Staff attention. */
export function overdueAbandonedRuns(
	store: TrackerPersistenceService,
	runs: TrackerRunReadRepository,
	now: number,
	canAutoLaunch = true
) {
	return abandonedItems(store).flatMap((row) =>
		abandonedAlertFor(store, row, runs.list({ itemId: row.id }), { now, canAutoLaunch })
	);
}

function abandonedAlertFor(
	store: TrackerPersistenceService,
	row: AbandonedItemRow,
	history: readonly TrackerListedRun[],
	context: { now: number; canAutoLaunch: boolean }
) {
	const { now } = context;
	if (
		hasLiveHandTmuxSession(store, row, now) ||
		history.some((run) => run.started_at != null && liveLaunchRun(run, store.node, now))
	)
		return [];
	const latest = history
		.filter((run) => run.started_at != null || run.outcome === 'abandoned')
		.at(-1);
	const exhausted =
		row.status === 'blocked' && Boolean(row.blocked_reason?.startsWith(exhaustedPrefix));
	if (!eligibleAbandonedRun(latest, exhausted, now)) return [];
	const attempts = attemptIdsFor(history, latest);
	const diagnostic = formatTrackerHostDiagnostic(
		extractTrackerHostDiagnostic(latest.failure_reason)
	);
	const holds = activeHolds(store, row, latest, context);
	return [
		{
			id: row.id,
			computer: latest.node,
			clock: `${latest.node}:${exhausted ? 'exhausted' : 'abandoned'}:${attempts.join(',')}:${latest.ended_at}:${holds.join(',')}`,
			kind: abandonedRunAlertKind,
			reason: escalationReason({
				id: row.id,
				node: latest.node,
				exhausted,
				attempts,
				diagnostic,
				holds
			})
		}
	];
}

function eligibleAbandonedRun(
	latest: TrackerListedRun | undefined,
	exhausted: boolean,
	now: number
): latest is TrackerListedRun & { ended_at: number } {
	return Boolean(
		latest?.state === 'finished' &&
		latest.outcome === 'abandoned' &&
		latest.failure_reason !== 'stopped by operator' &&
		latest.failure_reason !== 'launch cancelled before startup' &&
		latest.ended_at != null &&
		(exhausted || now - latest.ended_at >= recoveryGrace)
	);
}

function attemptIdsFor(history: readonly TrackerListedRun[], latest: TrackerListedRun) {
	const related = latest.auto_token
		? history.filter((run) => run.auto_token === latest.auto_token && run.outcome === 'abandoned')
		: [latest];
	return [...new Set((related.length ? related : [latest]).map(({ id }) => `#${id}`))];
}

function activeHolds(
	store: TrackerPersistenceService,
	row: AbandonedItemRow,
	latest: TrackerListedRun,
	{ now, canAutoLaunch }: { now: number; canAutoLaunch: boolean }
) {
	const holds: string[] = [];
	if (!canAutoLaunch) holds.push('automatic launch paused');
	const schedule = trackerScheduleHold(row, now);
	if (schedule) holds.push(`schedule: ${redactSecrets(schedule.reason).slice(0, 80)}`);
	if (row.chief_review) holds.push('chief-review hold');
	if (row.blocked_recheck_at && Date.parse(row.blocked_recheck_at) > now)
		holds.push('dependency wait');
	if (trackerProviderHold(store, latest.cli, now)) holds.push(`provider hold (${latest.cli})`);
	return holds;
}

function escalationReason({
	id,
	node,
	exhausted,
	attempts,
	diagnostic,
	holds
}: {
	id: string;
	node: string;
	exhausted: boolean;
	attempts: readonly string[];
	diagnostic: string;
	holds: readonly string[];
}) {
	const suffix = diagnostic ? ` ${diagnostic}` : '';
	const holdSuffix = holds.length ? ` Active holds: ${holds.join('; ')}.` : '';
	const target = id.slice(0, 6);
	if (exhausted)
		return `Retries exhausted on ${node} (attempts ${attempts.join(', ')}${suffix}).${holdSuffix} Chief of Staff: inspect host failure, clear holds if safe, and run \`tracker launch ${target}\`.`;
	return `Run ${attempts.join(', ')} on ${node} was abandoned${suffix} and no replacement has started.${holdSuffix} Chief of Staff: inspect host failure and relaunch with \`tracker launch ${target}\`.`;
}

function abandonedItems({ database }: TrackerPersistenceService) {
	const present = database.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?");
	const tables = ['runs', 'remote_runs'].filter((table) => present.get(table));
	if (!tables.length) return [];
	const receipts = tables.map(
		(table) => `EXISTS (SELECT 1 FROM ${table} WHERE item_id = i.id AND outcome = 'abandoned')`
	);
	return database
		.prepare(
			`SELECT i.*, ${trackerManualIntakeProjection} FROM items i
		WHERE i.deleted = 0 AND i.title IS NOT NULL AND coalesce(i.kind,'task') = 'task'
		AND (
			(i.status IN ('open','in_progress') AND (i.needs_daniel = 0 OR i.resolved = 1) AND i.chief_review IS NULL)
			OR (i.status = 'blocked' AND i.blocked_reason LIKE 'auto-launch gave up after %')
		)
		AND (${receipts.join(' OR ')})`
		)
		.all() as AbandonedItemRow[];
}
