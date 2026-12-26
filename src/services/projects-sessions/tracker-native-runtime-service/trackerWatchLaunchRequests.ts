// @harness-uid u_bl6xl2h4a3
import { trackerManualIntakeProjection } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { dispatchLaunchSource } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchItemFields';
import { liveLaunchRun } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchCommit';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import { trackerScheduleHold } from '../../../utils/projects-sessions/trackerScheduleHold';
import { canonicalNode } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import {
	recordWatchdogAlert,
	retainLaunchAlerts,
	urgentQueueAlertKind
} from './trackerHostWatchdogAlerts';
import { requestGrace } from './trackerQueueIdleWork';
import { abandonedRunAlertKind, overdueAbandonedRuns } from './trackerWatchAbandonedRuns';
import type { LaunchRequest, LaunchRequestRow } from './trackerWatchLaunchRequests.types';

export const launchWithoutRunKind = 'launch-without-run';
const minimumWaitAlertGrace = 5 * requestGrace;
const overdueQueueGrace = 30 * requestGrace;
const urgentQueueGrace = 15 * requestGrace;
const launchQueueStuckKind = 'launch-queue-stuck';

/** Track the current launch request even when the target host has no attached tmux pane. */
export function watchLaunchRequests(
	store: TrackerPersistenceService,
	now: number,
	canAutoLaunch = true
): boolean {
	const runs = new TrackerRunReadRepository(store.database, store.node);
	const due = unclaimedRequests(store, now).flatMap((request) => {
		if (request.source !== 'manual' && !canAutoLaunch && request.priority !== 'urgent') return [];

		const history = runs.list({ itemId: request.id });
		if (history.some((run) => run.started_at != null && liveLaunchRun(run, store.node, now)))
			return [];
		if (!request.auto && request.held && history.some((run) => run.started_at != null)) return [];
		const attempts = request.auto
			? history.filter((run) => run.auto_token === request.auto)
			: history;
		const alert = classifyLaunchWait(request, attempts);
		const { id, computer, clock } = request;
		return alert ? [{ id, computer, clock, ...alert }] : [];
	});
	due.push(...overdueAbandonedRuns(store, runs, now, canAutoLaunch));
	const keyFor = ({ id, kind }: (typeof due)[number]) => `${id}:${kind}`;
	const active = new Set(due.map(keyFor));
	retainLaunchAlerts(store, launchWithoutRunKind, active);
	retainLaunchAlerts(store, launchQueueStuckKind, active);
	retainLaunchAlerts(store, abandonedRunAlertKind, active);
	const previous = retainLaunchAlerts(store, urgentQueueAlertKind, active);
	let added = false;
	for (const request of due) {
		const { id, computer, clock, kind, reason } = request;
		const key = keyFor(request);
		if (previous[key]?.identity === clock) continue;
		recordWatchdogAlert(
			store,
			{ itemId: id, host: computer, kind, key, identity: clock, reason },
			now
		);
		added = true;
	}
	return added;
}

function launchWaitReason(
	request: LaunchRequest,
	kind: string,
	minutes: number,
	run?: ReturnType<TrackerRunReadRepository['list']>[number]
) {
	const { auto, due, heldReason, checkpoint, computer } = request;
	const detail = [
		heldReason ?? (checkpoint ? 'dependency wait' : null),
		checkpoint && `next checkpoint ${checkpoint}`
	]
		.filter(Boolean)
		.join('; ');
	const heldSuffix = detail ? ` Held: ${detail}.` : '';
	if (kind === launchWithoutRunKind)
		return `Launch request has had no run on ${computer} for at least ${minutes} minutes.${heldSuffix}`;
	if (!auto && !due)
		return `Urgent task has had no started run for more than ${minutes} minutes.${heldSuffix}`;
	const tag = run ? ` (run #${run.id}${run.failure_reason ? `: ${run.failure_reason}` : ''})` : '';
	return `Launch on ${computer} has been queued for more than ${minutes} minutes without a started run${tag}.${heldSuffix}`;
}

function classifyLaunchWait(
	request: ReturnType<typeof unclaimedRequests>[number],
	attempts: ReturnType<TrackerRunReadRepository['list']>
) {
	const urgent = request.priority === 'urgent';
	const wait = urgent ? urgentQueueGrace : overdueQueueGrace;
	const run = attempts.filter((attempt) => attempt.state === 'queued').at(-1);
	const blocked = (!attempts.length || run) && !attempts.some((r) => r.started_at != null);
	if (request.age > wait && blocked) {
		const kind = urgent ? urgentQueueAlertKind : launchQueueStuckKind;
		return { kind, reason: launchWaitReason(request, kind, wait / requestGrace, run) };
	}
	if (request.source !== 'manual' || attempts.length) return undefined;
	return {
		kind: launchWithoutRunKind,
		reason: launchWaitReason(request, launchWithoutRunKind, minimumWaitAlertGrace / requestGrace)
	};
}

function unclaimedRequests(store: TrackerPersistenceService, now: number) {
	const rows = store.database
		.prepare(
			`SELECT i.*, ${dispatchLaunchSource} AS source, ${trackerManualIntakeProjection},
			CASE WHEN auto IS NOT NULL THEN json_extract(clocks, '$.auto')
				WHEN due IS NOT NULL THEN json_extract(clocks, '$.due')
				ELSE coalesce(json_extract(clocks, '$.priority'), json_extract(clocks, '$.status')) END AS clock,
			coalesce(nullif(launch_target,'auto'),nullif(computer,'auto'),created_by,?) AS target
		FROM items i WHERE deleted = 0 AND title IS NOT NULL AND (auto IS NOT NULL OR priority = 'urgent')
		AND status IN ('open','in_progress') AND coalesce(kind, 'task') = 'task'
		AND (needs_daniel = 0 OR resolved = 1) AND chief_review IS NULL`
		)
		.all(store.node) as LaunchRequestRow[];
	return rows.flatMap((row) => toUnclaimedRequest(row, now));
}

const launchReady = (auto: string | null, due: string | null, now: number) =>
	Boolean(auto) || !due || Date.parse(due) <= now;

function claimableRequest(row: LaunchRequestRow, held: boolean, at: number, now: number): boolean {
	// A manual claim bypasses the schedule hold (see claimItemHold), so a held manual
	// request stays claimable here and its missing run still alerts, now with the hold
	// reason and expiry attached instead of looking unexplained.
	const ready = !held || row.priority === 'urgent' || row.source === 'manual';
	return (
		ready &&
		Boolean(row.clock) &&
		Boolean(at) &&
		launchReady(row.auto, row.due, now) &&
		now - at >= minimumWaitAlertGrace
	);
}

function toUnclaimedRequest(row: LaunchRequestRow, now: number) {
	const { id, auto, due, clock, source, priority, target } = row;
	const hold = trackerScheduleHold(row, now);
	const held = Boolean(hold);
	const at = trackerClockMilliseconds(clock ?? '');
	if (!claimableRequest(row, held, at, now) || !clock) return [];
	const computer = canonicalNode(target, {});
	const checkpoint = launchCheckpoint(row, hold);
	return [
		{
			id,
			auto,
			due,
			clock,
			source,
			priority,
			held,
			heldReason: hold?.reason ?? null,
			checkpoint,
			age: now - at,
			computer
		}
	];
}

function launchCheckpoint(
	row: LaunchRequestRow,
	hold: ReturnType<typeof trackerScheduleHold>
): string | null {
	return hold?.until ?? row.blocked_recheck_at ?? null;
}
