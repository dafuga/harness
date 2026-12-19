// @harness-uid u_bl6xl2h4a3
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { trackerManualIntakeProjection } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { randomUUID } from 'node:crypto';
import { dispatchLaunchSource } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchItemFields';
import { liveLaunchRun } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchCommit';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import { trackerScheduleHold } from '../../../utils/projects-sessions/trackerScheduleHold';
import type {
	TrackerItem,
	TrackerItemRow
} from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerDispatcherService } from '../../agents-providers/TrackerDispatcherService';
import { watchdogManualPrefix } from '../WatchdogPaneService';
import type { WatchdogScan } from '../WatchdogPaneService.types';
import { trackerSessionItemPrefix } from '../tracker-local-api-service/trackerLocalItemMutation';
import {
	canonicalNode,
	finalReportHold
} from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert, urgentQueueAlertKind } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import { abandonedRunAlertKind, overdueAbandonedRuns } from './trackerWatchAbandonedRuns';

export const launchWithoutRunKind = 'launch-without-run';
const requestGrace = 60_000;
const overdueQueueGrace = 30 * requestGrace;
const urgentQueueGrace = 15 * requestGrace;
const launchQueueStuckKind = 'launch-queue-stuck';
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
		if (existingWork(item, runs)) continue;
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

function existingWork(item: TrackerItem, runs: TrackerRunReadRepository) {
	const history = runs.list({ itemId: item.id });
	if (item.auto && !history.some((run) => run.auto_token === item.auto)) return true;
	const latest = history.at(-1);
	if (latest && finalReportHold(latest, Date.parse(item.answered_at ?? '') || 0)) return true;
	// The dropped-session policy already owns recovery after a started attempt.
	return item.status === 'in_progress' && history.some((run) => run.started_at != null);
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
	due.push(...overdueAbandonedRuns(store, runs, now));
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
	{ auto, due, held, computer }: ReturnType<typeof unclaimedRequests>[number],
	kind: string,
	minutes: number,
	run?: ReturnType<TrackerRunReadRepository['list']>[number]
) {
	if (kind === launchWithoutRunKind)
		return `Launch request has had no run on ${computer} for at least 60 seconds.`;
	if (!auto && !due)
		return `Urgent task has had no started run for more than ${minutes} minutes${held ? ' (auto-launch paused)' : ''}.`;
	const tag = run ? ` (run #${run.id}${run.failure_reason ? `: ${run.failure_reason}` : ''})` : '';
	return `Launch on ${computer} has been queued for more than ${minutes} minutes without a started run${tag}.`;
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
		reason: launchWaitReason(request, launchWithoutRunKind, 1)
	};
}

function retainLaunchAlerts(store: TrackerPersistenceService, kind: string, active: Set<string>) {
	const previous = readWatchdogAlerts(store);
	const retained = Object.entries(previous).filter(
		([key, alert]) => alert.kind !== kind || active.has(key)
	);
	if (retained.length !== Object.keys(previous).length)
		store.writeMeta({ watchdog_alerts: JSON.stringify(Object.fromEntries(retained)) });
	return previous;
}

type LaunchRequestRow = TrackerItemRow & {
	auto: string | null;
	clock: string | null;
	target: string;
	source: string;
	priority: string | null;
};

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

function toUnclaimedRequest(row: LaunchRequestRow, now: number) {
	const { id, auto, clock, target, source, priority, due } = row;
	const held = source !== 'manual' && Boolean(trackerScheduleHold(row, now));
	const at = trackerClockMilliseconds(clock ?? '');
	const ready = !held || priority === 'urgent';
	if (!ready || !clock || !at || !launchReady(auto, due, now) || now - at < requestGrace) return [];
	const computer = canonicalNode(target, {});
	return [{ id, auto, due, clock, source, priority, held, age: now - at, computer }];
}
