// @harness-uid u_bl6xl2h4a3
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { liveLaunchRun } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchCommit';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import {
	blockedWaitRef,
	blockedWaitRefs,
	dependencyWaitState,
	finishedRunLabel,
	formatPendingGates,
	isParkedBlockedReason,
	isParkedUpstream,
	latestFinishedRun,
	parkedUpstreamLabel,
	parkedUpstreamsOf,
	pendingBlockedGates,
	resolveUpstreamId,
	resolvedUpstreamIds,
	upstreamPausedReason
} from './trackerBlockedGates';
import type {
	TrackerDependencyEvaluation,
	TrackerDependencyWait,
	TrackerDependencyWaitItem,
	TrackerDependencyWaitState,
	TrackerPendingGate,
	UpstreamWaitRow
} from './trackerBlockedGates';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';

export {
	blockedWaitRef,
	blockedWaitRefs,
	formatPendingGates,
	isParkedBlockedReason,
	isParkedUpstream,
	pendingBlockedGates,
	resolveUpstreamId
};
export type {
	TrackerDependencyEvaluation,
	TrackerDependencyWait,
	TrackerDependencyWaitItem,
	TrackerDependencyWaitState,
	TrackerPendingGate
};

export const dependencyWaitAlertKind = 'dependency-wait';

const seenRunKey = (itemId: string) => `dependency_wait_seen:${itemId}`;

/** Read the blocked wait of an item, resolving every monitoring upstream ref when possible. */
export function dependencyWaitFor(
	database: SqliteDatabase,
	item: TrackerDependencyWaitItem
): TrackerDependencyWait | undefined {
	const refs = blockedWaitRefs(item);
	if (!refs.length) return undefined;
	const upstreamIds = [
		...new Set(
			refs
				.map((ref) => resolveUpstreamId(database, ref))
				.filter((id): id is string => Boolean(id) && id !== item.id)
		)
	];
	const recheck = item.blocked_recheck_at ? Date.parse(item.blocked_recheck_at) : NaN;
	const structuredParked = item.blocked_parked === true || Number(item.blocked_parked ?? 0) === 1;
	return {
		ref: refs[0],
		upstreamId: upstreamIds[0],
		owner: [item.blocked_owner?.trim(), item.owner].find(Boolean) ?? null,
		recheckAt: Number.isNaN(recheck) ? null : recheck,
		refs,
		upstreamIds,
		parked: !structuredParked && isParkedBlockedReason(item.blocked_reason)
	};
}

/**
 * Classify a wait against local and replicated runs. `ready` means every resolved upstream item
 * itself is done (a finished run or passing tests alone never releases the hold); `active` means
 * a live primary upstream run before the checkpoint; `parked` means the dependent itself carries
 * an explicit legacy `parked:` disposition, so monitoring stays quiet; actionable non-active
 * waits are missed, failed, paused (including an upstream triage parked/ignored) or stale (a
 * primary upstream run exited and none replaced it). `pending` means no upstream run is seen yet.
 */
export function evaluateDependencyWait(
	store: Pick<TrackerPersistenceService, 'database' | 'node'>,
	wait: TrackerDependencyWait,
	now: number
): TrackerDependencyEvaluation {
	const upstreamIds = resolvedUpstreamIds(wait);
	if (!upstreamIds.length) return { wait, state: 'unresolved' };
	const fetchUpstream = store.database.prepare(
		`SELECT id, status, title, blocked_reason, ignored_until, schedule_off, schedule_never,
		schedule_hold_reason, clocks, created_at, updated_at, 0 AS legacy_adapter_manual
		FROM items WHERE id = ?`
	);
	const upstreams = upstreamIds
		.map((id) => fetchUpstream.get(id) as UpstreamWaitRow | undefined)
		.filter((row): row is UpstreamWaitRow => Boolean(row));
	if (!upstreams.length) return { wait, state: 'unresolved' };
	const upstream = upstreams[0];
	const runs = new TrackerRunReadRepository(store.database, store.node).list({
		itemId: upstream.id
	});
	const liveRun = runs.find((run) => liveLaunchRun(run, store.node, now));
	const latestFinished = latestFinishedRun(runs);
	const pausedReason = upstreamPausedReason(upstream, now);
	const parkedUpstreams = upstreams.filter(isParkedUpstream);
	const state = dependencyWaitState({
		wait,
		allDone: upstreams.every(({ status }) => status === 'done'),
		parkedUpstream: parkedUpstreams.length > 0,
		pausedReason,
		liveRun,
		latestFinished,
		now
	});
	return { wait, upstream, upstreams, pausedReason, liveRun, latestFinished, state };
}

/**
 * Whether a verified dependency wait handles a stall report for the item: active, ready and
 * explicitly parked waits stay quiet with no retro; missed, paused, stale and failed waits alert
 * the owner once instead of a retro, and a pending wait quiets only while its structured
 * checkpoint is still ahead.
 */
export function dependencyWaitHandlesReport(
	store: TrackerPersistenceService,
	item: TrackerDependencyWaitItem,
	now: number
): boolean {
	const wait = dependencyWaitFor(store.database, item);
	if (!wait?.upstreamId) return false;
	const evaluation = evaluateDependencyWait(store, wait, now);
	if (
		evaluation.state === 'active' ||
		evaluation.state === 'ready' ||
		evaluation.state === 'parked'
	)
		return true;
	if (evaluation.state === 'pending') return wait.recheckAt !== null && now < wait.recheckAt;
	alertDependencyWait(store, item.id, evaluation, now);
	return true;
}

/** Surface exactly one actionable watchdog alert for a missed, paused, stale or failed wait. */
export function alertDependencyWait(
	store: TrackerPersistenceService,
	itemId: string,
	evaluation: TrackerDependencyEvaluation,
	now: number
): void {
	const { wait, upstream, latestFinished } = evaluation;
	if (!upstream) return;
	const owner = wait.owner ?? 'Chief of Staff';
	const detail = dependencyWaitDetail(evaluation, now);
	const parked = parkedUpstreamsOf(evaluation);
	const followUp = parked.length
		? 'give this item an explicit disposition (parked or active) with an owner and a dated or ' +
			'event-based review trigger; holds and auto-launch stay unchanged'
		: 'check the upstream item, then update the blocker or relaunch the owner';
	const reason =
		`Dependency wait on ${upstream.id.slice(0, 6)} is ${evaluation.state}: ${detail}. ` +
		`Owner: ${owner}. Item ${itemId.slice(0, 6)} stays blocked; ${followUp}.`;
	const latestKey = latestFinished
		? `${latestFinished.node}:${latestFinished.id}:${latestFinished.outcome ?? 'finished'}`
		: 'none';
	const pauseKey = evaluation.pausedReason ?? 'none';
	const parkedKey = parked.length
		? `|parked:${parked.map((row) => `${row.id}:${row.status}:${row.ignored_until ?? 'none'}`).join(',')}`
		: '';
	recordWatchdogAlert(
		store,
		{
			itemId,
			kind: dependencyWaitAlertKind,
			key: `${itemId}:${dependencyWaitAlertKind}`,
			reason,
			identity: `${upstream.id}:${latestKey}:${pauseKey}:${wait.recheckAt ?? 'none'}:${evaluation.state}${parkedKey}`
		},
		now
	);
}

function dependencyWaitDetail(evaluation: TrackerDependencyEvaluation, now: number): string {
	const { wait, latestFinished, pausedReason } = evaluation;
	const runLabel = finishedRunLabel(latestFinished);
	const parkedLabel = parkedUpstreamLabel(parkedUpstreamsOf(evaluation));
	if (evaluation.state === 'missed')
		return `${parkedLabel}recheck time ${new Date(wait.recheckAt ?? now).toISOString()} passed; ${runLabel}`;
	if (evaluation.state === 'paused')
		return `${parkedLabel || `${pausedReason ?? 'upstream is paused'}; `}${runLabel}`;
	return evaluation.state === 'failed' ? runLabel : `no live upstream run; ${runLabel}`;
}

/** Persist an upstream run exit on the waiting item, once per exited run. */
export function persistDependencyExit(
	store: TrackerPersistenceService,
	itemId: string,
	evaluation: TrackerDependencyEvaluation
): void {
	const { upstream, latestFinished } = evaluation;
	if (!upstream || !latestFinished) return;
	const seen = `${latestFinished.node}:${latestFinished.id}`;
	if (store.getMeta(seenRunKey(itemId)) === seen) return;
	const text =
		`dependency ${upstream.id.slice(0, 6)} run #${latestFinished.id} on ${latestFinished.node} ` +
		`exited ${latestFinished.outcome ?? 'finished'}` +
		(latestFinished.failure_reason ? `: ${latestFinished.failure_reason}` : '');
	store.appendLocal({ itemId, fields: { 'note+': text } }, () =>
		store.writeMeta({ [seenRunKey(itemId)]: seen })
	);
}

interface BlockedWaitRow extends TrackerDependencyWaitItem {
	blocked_on: string | null;
	blocked_owner: string | null;
	blocked_recheck_at: string | null;
	blocked_reason: string | null;
	blocked_parked: number | null;
	owner: string | null;
}

/**
 * Sweep blocked waits: persist peer run exits on the waiting items and alert once when a wait
 * goes missed, paused, stale or failed, including dependents of upstreams triage parked or
 * ignored. Explicitly prose-parked dependents stay quiet. Readiness itself is left to
 * dependency release and its holds; the sweep never rewrites status, holds or auto-launch.
 */
export function sweepDependencyWaits(store: TrackerPersistenceService, now = store.now()): void {
	const rows = store.database
		.prepare(
			`SELECT id, blocked_on, blocked_owner, blocked_recheck_at, blocked_reason, blocked_parked, owner FROM items
			WHERE deleted = 0 AND title IS NOT NULL AND title NOT LIKE 'Retro: %' AND status = 'blocked'
			AND (needs_daniel = 0 OR resolved = 1) AND chief_review IS NULL
			AND (blocked_on IS NOT NULL OR blocked_reason LIKE '%waiting on%'
				OR blocked_reason LIKE 'parked:%' OR blocked_reason LIKE '%depends on%')`
		)
		.all() as BlockedWaitRow[];
	for (const row of rows) {
		const wait = dependencyWaitFor(store.database, row);
		if (!wait) continue;
		const evaluation = evaluateDependencyWait(store, wait, now);
		persistDependencyExit(store, row.id, evaluation);
		if (['missed', 'failed', 'paused', 'stale'].includes(evaluation.state))
			alertDependencyWait(store, row.id, evaluation, now);
	}
}
