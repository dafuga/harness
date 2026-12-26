// @harness-uid u_bl6xl2h4a3
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { liveLaunchRun } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchCommit';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { readTrackerApproval } from './trackerApprovalWaits';
import { hasLiveHandTmuxSession } from './trackerExpectedWait';
import { withCachedWatchdogAlerts } from './watchdogAlertsCache';
import {
	alertBatchDependencyWait,
	alertDependencyWait,
	alertUnresolvedDependencyWait,
	dependencyReportRoute,
	dependencyWaitAlertKind,
	persistDependencyExit
} from './trackerDependencyReport';
import { isLandingWait } from './trackerLandingHandoffs';
import { releaseWaitHandlesReport, sweepReleaseWait } from './trackerReleaseWaits';

import type {
	BlockedWaitRow,
	DependencyWaitStateInput,
	TrackerDependencyEvaluation,
	TrackerDependencyWait,
	TrackerDependencyWaitItem,
	TrackerDependencyWaitState
} from './trackerDependencyWaits.types';

export { dependencyWaitAlertKind };
export type {
	TrackerDependencyEvaluation,
	TrackerDependencyWait,
	TrackerDependencyWaitItem,
	TrackerDependencyWaitState
};

const leadingWait = /^waiting on (?:item )?([a-z0-9]{6,10})\b/i;
const quietStates = new Set<TrackerDependencyWaitState>(['active', 'ready', 'awaiting-approval']);
const failedOutcomes = new Set(['failed', 'abandoned', 'timed_out']);
const dependencyWaitAlertGraceMs = 5 * 60_000;

/** The upstream ref of a blocked wait: the structured field, else a leading `waiting on <id>`. */
export function blockedWaitRef(item: TrackerDependencyWaitItem): string | undefined {
	const structured = item.blocked_on?.trim().toLowerCase();
	if (structured) return structured;
	return leadingWait.exec(item.blocked_reason?.trim() ?? '')?.[1].toLowerCase();
}

/**
 * True when a blocked reason names several independently actionable dependencies (PR refs
 * or digit-bearing item ids) but no complete structured wait covers them: each dependency
 * needs its own named owner and timed recheck instead of one combined free-form block.
 */
export function isBatchDependencyWait(item: TrackerDependencyWaitItem): boolean {
	const reason = item.blocked_reason?.trim() ?? '';
	if (!/^waiting on\b/i.test(reason)) return false;
	const structured =
		item.blocked_on?.trim() && item.blocked_owner?.trim() && item.blocked_recheck_at;
	if (structured) return false;
	return dependencyMarkers(reason) >= 2;
}

function dependencyMarkers(reason: string): number {
	const prs = reason.match(/#\d+\b/g)?.length ?? 0;
	const ids = (reason.toLowerCase().match(/\b[a-z0-9]{6,10}\b/g) ?? []).filter((token) =>
		/\d/.test(token)
	).length;
	return prs + ids;
}

/** Resolve an item ref by exact id or unique prefix; an ambiguous prefix resolves to nothing. */
export function resolveUpstreamId(database: SqliteDatabase, ref: string): string | undefined {
	const key = ref.trim().toLowerCase();
	if (!key) return undefined;
	const exact = database
		.prepare('SELECT id FROM items WHERE id = ? AND deleted = 0 AND title IS NOT NULL')
		.get(key) as { id: string } | undefined;
	if (exact) return exact.id;
	const rows = database
		.prepare(
			'SELECT id FROM items WHERE id >= ? AND id < ? AND deleted = 0 AND title IS NOT NULL LIMIT 2'
		)
		.all(key, `${key}\uffff`) as { id: string }[];
	return rows.length === 1 ? rows[0].id : undefined;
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
	store: Pick<TrackerPersistenceService, 'database' | 'node' | 'getMeta'>,
	wait: TrackerDependencyWait,
	now: number
): TrackerDependencyEvaluation {
	if (!wait.upstreamId) return { wait, state: 'unresolved' };
	const upstream = store.database
		.prepare('SELECT id, status, title, blocked_reason FROM items WHERE id = ?')
		.get(wait.upstreamId) as
		| (NonNullable<TrackerDependencyEvaluation['upstream']> & { blocked_reason: string | null })
		| undefined;
	if (!upstream) return { wait, state: 'unresolved' };
	const runs = new TrackerRunReadRepository(store.database, store.node).list({
		itemId: upstream.id
	});
	const liveRun = runs.find((run) => liveLaunchRun(run, store.node, now));
	const live = Boolean(liveRun) || hasLiveHandTmuxSession(store, upstream, now);
	const latestFinished = latestFinishedRun(runs);
	const state = wait.approvalSince
		? approvalWaitState(store.database, wait, now)
		: dependencyWaitState({
				wait,
				upstreamStatus: upstream.status,
				live,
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

function dependencyWaitState({
	wait,
	upstreamStatus,
	live,
	latestFinished,
	now
}: DependencyWaitStateInput): TrackerDependencyWaitState {
	if (upstreamStatus === 'done') return 'ready';
	const missed = wait.recheckAt !== null && now >= wait.recheckAt;
	if (missed) return 'missed';
	if (upstreamStatus === 'ignored') return 'stale';
	if (live) return 'active';
	if (latestFinished) return failedOutcomes.has(latestFinished.outcome ?? '') ? 'failed' : 'stale';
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
	if (isLandingWait(store, item)) return true;
	if (releaseWaitHandlesReport(store, item, now)) return true;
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

/**
 * Sweep blocked waits: persist peer run exits on the waiting items and alert once when a wait
 * goes missed, stale or failed. Readiness itself is left to dependency release and its holds.
 */
export function sweepDependencyWaits(store: TrackerPersistenceService, now = store.now()): void {
	const rows = store.database
		.prepare(
			`SELECT id, blocked_on, blocked_owner, blocked_recheck_at, blocked_approval, blocked_reason, owner, clocks FROM items
			WHERE deleted = 0 AND title IS NOT NULL AND title NOT LIKE 'Retro: %' AND status = 'blocked'
			AND (needs_daniel = 0 OR resolved = 1) AND chief_review IS NULL
			AND (blocked_on IS NOT NULL OR blocked_reason LIKE 'waiting on %' OR (blocked_owner IS NOT NULL AND blocked_recheck_at IS NOT NULL))`
		)
		.all() as (BlockedWaitRow & { clocks?: string | null })[];
	withCachedWatchdogAlerts(store, () => {
		for (const row of rows) {
			if (isLandingWait(store, row)) continue;
			const wait = dependencyWaitFor(store.database, row);
			if (!wait) {
				sweepReleaseWait(store, row, now);
				continue;
			}
			const evaluation = evaluateDependencyWait(store, wait, now);
			if (isBatchDependencyWait(row)) alertBatchDependencyWait(store, row, now);
			if (evaluation.state !== 'active') persistDependencyExit(store, row.id, evaluation);
			if (
				['missed', 'failed', 'stale'].includes(evaluation.state) &&
				!withinWaitAlertGrace(row.clocks, evaluation, now)
			)
				alertDependencyWait(store, row.id, evaluation, now);
		}
	});
}

function withinWaitAlertGrace(
	clocksJson: string | null | undefined,
	evaluation: TrackerDependencyEvaluation,
	now: number
): boolean {
	if (evaluation.state === 'missed' || evaluation.upstream?.status === 'ignored') return false;
	const endedAt = evaluation.latestFinished?.ended_at ?? 0;
	if (endedAt && now - endedAt < dependencyWaitAlertGraceMs) return true;
	const clocks = JSON.parse(clocksJson ?? '{}') as Record<string, string>;
	const blockedAt = Math.max(
		...['status', 'blocked_on', 'blocked_reason'].map((field) =>
			trackerClockMilliseconds(clocks[field] ?? '')
		)
	);
	return blockedAt > 0 && now - blockedAt < dependencyWaitAlertGraceMs;
}
