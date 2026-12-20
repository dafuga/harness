// @harness-uid u_bl6xl2h4a3
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { liveLaunchRun } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchCommit';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { readTrackerApproval } from './trackerApprovalWaits';
import {
	alertDependencyWait,
	alertUnresolvedDependencyWait,
	dependencyReportRoute,
	dependencyWaitAlertKind,
	persistDependencyExit
} from './trackerDependencyReport';

export { dependencyWaitAlertKind };

/** The blocked-wait fields a dependency evaluation needs; extra item fields are ignored. */
export interface TrackerDependencyWaitItem {
	id: string;
	status?: string | null;
	blocked_on?: string | null;
	blocked_owner?: string | null;
	blocked_recheck_at?: string | null;
	blocked_approval?: string | null;
	blocked_reason?: string | null;
	owner?: string | null;
}

export interface TrackerDependencyWait {
	ref: string;
	upstreamId: string | undefined;
	owner: string | null;
	recheckAt: number | null;
	/** Set when the wait is for a decision on the upstream, recorded at or after this time. */
	approvalSince: string | null;
}

export type TrackerDependencyWaitState =
	| 'ready'
	| 'active'
	| 'missed'
	| 'failed'
	| 'stale'
	| 'pending'
	| 'awaiting-approval'
	| 'unresolved';

export interface TrackerDependencyEvaluation {
	wait: TrackerDependencyWait;
	state: TrackerDependencyWaitState;
	upstream?: { id: string; status: string | null; title: string | null };
	liveRun?: TrackerListedRun;
	latestFinished?: TrackerListedRun;
}

const leadingWait = /^waiting on (?:item )?([a-z0-9]{6,10})\b/i;
const quietStates = new Set<TrackerDependencyWaitState>(['active', 'ready', 'awaiting-approval']);
const failedOutcomes = new Set(['failed', 'abandoned', 'timed_out']);

/** The upstream ref of a blocked wait: the structured field, else a leading `waiting on <id>`. */
export function blockedWaitRef(item: TrackerDependencyWaitItem): string | undefined {
	const structured = item.blocked_on?.trim().toLowerCase();
	if (structured) return structured;
	return leadingWait.exec(item.blocked_reason?.trim() ?? '')?.[1].toLowerCase();
}

/** Resolve an item ref by exact id or unique prefix; an ambiguous prefix resolves to nothing. */
export function resolveUpstreamId(database: SqliteDatabase, ref: string): string | undefined {
	const rows = database
		.prepare(
			`SELECT id FROM items WHERE deleted = 0 AND title IS NOT NULL
			AND id LIKE ? || '%' ORDER BY (id = ?) DESC LIMIT 2`
		)
		.all(ref, ref) as { id: string }[];
	const [first, second] = rows;
	if (!first) return undefined;
	return first.id === ref || !second ? first.id : undefined;
}

/** Read the structured wait of a blocked item, resolving its upstream item when possible. */
export function dependencyWaitFor(
	database: SqliteDatabase,
	item: TrackerDependencyWaitItem
): TrackerDependencyWait | undefined {
	const ref = blockedWaitRef(item);
	if (!ref) return undefined;
	const recheck = item.blocked_recheck_at ? Date.parse(item.blocked_recheck_at) : NaN;
	return {
		ref,
		upstreamId: resolveUpstreamId(database, ref),
		owner: [item.blocked_owner?.trim(), item.owner].find(Boolean) ?? null,
		recheckAt: Number.isNaN(recheck) ? null : recheck,
		approvalSince: item.blocked_approval ?? null
	};
}

/**
 * Classify a wait against local and replicated runs. `ready` means the upstream item itself is
 * done (a finished run or passing tests alone never releases the hold); `active` means a live
 * upstream run before the checkpoint; actionable non-active waits are missed, failed or stale
 * (an upstream run exited and none replaced it). `pending` means no upstream run is seen yet.
 */
export function evaluateDependencyWait(
	store: Pick<TrackerPersistenceService, 'database' | 'node'>,
	wait: TrackerDependencyWait,
	now: number
): TrackerDependencyEvaluation {
	if (!wait.upstreamId) return { wait, state: 'unresolved' };
	const upstream = store.database
		.prepare('SELECT id, status, title FROM items WHERE id = ?')
		.get(wait.upstreamId) as TrackerDependencyEvaluation['upstream'];
	if (!upstream) return { wait, state: 'unresolved' };
	const runs = new TrackerRunReadRepository(store.database, store.node).list({
		itemId: upstream.id
	});
	const liveRun = runs.find((run) => liveLaunchRun(run, store.node, now));
	const latestFinished = latestFinishedRun(runs);
	const state = wait.approvalSince
		? approvalWaitState(store.database, wait, now)
		: dependencyWaitState({
				wait,
				upstreamStatus: upstream.status,
				liveRun,
				latestFinished,
				now
			});
	return { wait, upstream, liveRun, latestFinished, state };
}

function latestFinishedRun(runs: readonly TrackerListedRun[]): TrackerListedRun | undefined {
	return runs
		.filter((run) => run.state === 'finished')
		.sort(
			(left, right) =>
				(left.ended_at ?? left.queued_at ?? 0) - (right.ended_at ?? right.queued_at ?? 0) ||
				left.id - right.id
		)
		.at(-1);
}

interface DependencyWaitStateInput {
	wait: TrackerDependencyWait;
	upstreamStatus: string | null;
	liveRun: TrackerListedRun | undefined;
	latestFinished: TrackerListedRun | undefined;
	now: number;
}

function dependencyWaitState({
	wait,
	upstreamStatus,
	liveRun,
	latestFinished,
	now
}: DependencyWaitStateInput): TrackerDependencyWaitState {
	if (upstreamStatus === 'done') return 'ready';
	const missed = wait.recheckAt !== null && now >= wait.recheckAt;
	if (liveRun) return missed ? 'missed' : 'active';
	if (missed) return 'missed';
	if (latestFinished && failedOutcomes.has(latestFinished.outcome ?? '')) return 'failed';
	if (latestFinished) return 'stale';
	// No upstream run has been seen yet: not verified active, but not stale either. A future
	// checkpoint still quiets stall reports; without one the caller alerts the owner instead.
	return 'pending';
}

/** Only the decision ends an approval wait: a finished design, or its exited run, is undecided. */
function approvalWaitState(
	database: SqliteDatabase,
	wait: TrackerDependencyWait,
	now: number
): TrackerDependencyWaitState {
	if (readTrackerApproval(database, wait)) return 'ready';
	return wait.recheckAt !== null && now >= wait.recheckAt ? 'missed' : 'awaiting-approval';
}

/**
 * Whether a verified dependency wait handles a stall report for the item: active and ready
 * waits stay quiet, missed, stale, failed and uncheckpointed pending waits alert the owner
 * once instead of a retro, and a pending wait quiets only while its checkpoint is ahead.
 *
 * An explicit dependency ref the item no longer carries (released or superseded before the
 * run-exit report was processed) still suppresses the report silently: the report's own
 * reason is the surviving hold intent. An explicit ref that resolves to no tracker item
 * routes to the accountable owner once instead of launching a retro.
 */
export function dependencyWaitHandlesReport(
	store: TrackerPersistenceService,
	item: TrackerDependencyWaitItem,
	now: number,
	eventReason?: string
): boolean {
	const route = dependencyReportRoute(item, dependencyWaitFor(store.database, item), eventReason);
	if (!route) return false;
	if (route.kind === 'silent') return true;
	if (route.kind === 'unresolved') {
		alertUnresolvedDependencyWait(store, item, route.ref, now);
		return true;
	}
	return recordResolvedDependencyWait(store, item, route.wait, now);
}

function recordResolvedDependencyWait(
	store: TrackerPersistenceService,
	item: TrackerDependencyWaitItem,
	wait: TrackerDependencyWait,
	now: number
): boolean {
	const evaluation = evaluateDependencyWait(store, wait, now);
	if (quietStates.has(evaluation.state)) return true;
	if (evaluation.state === 'pending' && wait.recheckAt !== null && now < wait.recheckAt)
		return true;
	alertDependencyWait(store, item.id, evaluation, now);
	return true;
}

interface BlockedWaitRow extends TrackerDependencyWaitItem {
	blocked_on: string | null;
	blocked_owner: string | null;
	blocked_recheck_at: string | null;
	blocked_reason: string | null;
	owner: string | null;
}

/**
 * Sweep blocked waits: persist peer run exits on the waiting items and alert once when a wait
 * goes missed, stale or failed. Readiness itself is left to dependency release and its holds.
 */
export function sweepDependencyWaits(store: TrackerPersistenceService, now = store.now()): void {
	const rows = store.database
		.prepare(
			`SELECT id, blocked_on, blocked_owner, blocked_recheck_at, blocked_approval, blocked_reason,
			owner FROM items
			WHERE deleted = 0 AND title IS NOT NULL AND title NOT LIKE 'Retro: %' AND status = 'blocked'
			AND (needs_daniel = 0 OR resolved = 1) AND chief_review IS NULL
			AND (blocked_on IS NOT NULL OR blocked_reason LIKE 'waiting on %')`
		)
		.all() as BlockedWaitRow[];
	for (const row of rows) {
		const wait = dependencyWaitFor(store.database, row);
		if (!wait) continue;
		const evaluation = evaluateDependencyWait(store, wait, now);
		persistDependencyExit(store, row.id, evaluation);
		if (['missed', 'failed', 'stale'].includes(evaluation.state))
			alertDependencyWait(store, row.id, evaluation, now);
	}
}
