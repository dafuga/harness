// @harness-uid u_bl6xl2h4a3
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { liveLaunchRun } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchCommit';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';

export const dependencyWaitAlertKind = 'dependency-wait';

/** The blocked-wait fields a dependency evaluation needs; extra item fields are ignored. */
export interface TrackerDependencyWaitItem {
	id: string;
	blocked_on?: string | null;
	blocked_owner?: string | null;
	blocked_recheck_at?: string | null;
	blocked_reason?: string | null;
	owner?: string | null;
}

export interface TrackerDependencyWait {
	ref: string;
	upstreamId: string | undefined;
	owner: string | null;
	recheckAt: number | null;
}

export type TrackerDependencyWaitState =
	| 'ready'
	| 'active'
	| 'missed'
	| 'failed'
	| 'stale'
	| 'pending'
	| 'unresolved';

export interface TrackerDependencyEvaluation {
	wait: TrackerDependencyWait;
	state: TrackerDependencyWaitState;
	upstream?: { id: string; status: string | null; title: string | null };
	liveRun?: TrackerListedRun;
	latestFinished?: TrackerListedRun;
}

const leadingWait = /^waiting on (?:item )?([a-z0-9]{6,10})\b/i;
const failedOutcomes = new Set(['failed', 'abandoned', 'timed_out']);
const seenRunKey = (itemId: string) => `dependency_wait_seen:${itemId}`;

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
		recheckAt: Number.isNaN(recheck) ? null : recheck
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
	const state = dependencyWaitState({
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
	// checkpoint still quiets stall reports; without one the caller's legacy rules decide.
	return 'pending';
}

/**
 * Whether a verified dependency wait handles a stall report for the item: active and ready
 * waits stay quiet, missed, stale and failed waits alert the owner once instead of a retro,
 * and a pending wait quiets only while its structured checkpoint is still ahead.
 */
export function dependencyWaitHandlesReport(
	store: TrackerPersistenceService,
	item: TrackerDependencyWaitItem,
	now: number
): boolean {
	const wait = dependencyWaitFor(store.database, item);
	if (!wait?.upstreamId) return false;
	const evaluation = evaluateDependencyWait(store, wait, now);
	if (evaluation.state === 'active' || evaluation.state === 'ready') return true;
	if (evaluation.state === 'pending') return wait.recheckAt !== null && now < wait.recheckAt;
	alertDependencyWait(store, item.id, evaluation, now);
	return true;
}

/** Surface exactly one actionable watchdog alert for a missed, stale or failed wait. */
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
	const reason =
		`Dependency wait on ${upstream.id.slice(0, 6)} is ${evaluation.state}: ${detail}. ` +
		`Owner: ${owner}. Item ${itemId.slice(0, 6)} stays blocked; check the upstream item, ` +
		'then update the blocker or relaunch the owner.';
	const latestKey = latestFinished
		? `${latestFinished.node}:${latestFinished.id}:${latestFinished.outcome ?? 'finished'}`
		: 'none';
	recordWatchdogAlert(
		store,
		{
			itemId,
			kind: dependencyWaitAlertKind,
			key: `${itemId}:${dependencyWaitAlertKind}`,
			reason,
			identity: `${upstream.id}:${latestKey}:${wait.recheckAt ?? 'none'}:${evaluation.state}`
		},
		now
	);
}

function dependencyWaitDetail(evaluation: TrackerDependencyEvaluation, now: number): string {
	const { wait, latestFinished } = evaluation;
	const runLabel = latestFinished
		? `latest run #${latestFinished.id} on ${latestFinished.node} ended ${latestFinished.outcome ?? 'finished'}${latestFinished.failure_reason ? `: ${latestFinished.failure_reason}` : ''}`
		: 'no upstream run yet';
	if (evaluation.state === 'missed')
		return `recheck time ${new Date(wait.recheckAt ?? now).toISOString()} passed; ${runLabel}`;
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
	owner: string | null;
}

/**
 * Sweep blocked waits: persist peer run exits on the waiting items and alert once when a wait
 * goes missed, stale or failed. Readiness itself is left to dependency release and its holds.
 */
export function sweepDependencyWaits(store: TrackerPersistenceService, now = store.now()): void {
	const rows = store.database
		.prepare(
			`SELECT id, blocked_on, blocked_owner, blocked_recheck_at, blocked_reason, owner FROM items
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
