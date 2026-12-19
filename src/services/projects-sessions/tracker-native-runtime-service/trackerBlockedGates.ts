// @harness-uid u_bl6xl2h4a3
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import { parseBlockedGates } from '../../../utils/projects-sessions/normalizeBlockedGates';
import {
	describeTrackerScheduleHold,
	trackerScheduleHold
} from '../../../utils/projects-sessions/trackerScheduleHold';
import type { TrackerScheduleFields } from '../../../utils/projects-sessions/trackerScheduleHold.types';

/** The blocked-wait fields a dependency evaluation needs; extra item fields are ignored. */
export interface TrackerDependencyWaitItem {
	id: string;
	blocked_on?: string | null;
	blocked_owner?: string | null;
	blocked_recheck_at?: string | null;
	blocked_reason?: string | null;
	blocked_parked?: boolean | number | null;
	owner?: string | null;
}

export interface TrackerDependencyWait {
	ref: string;
	upstreamId: string | undefined;
	owner: string | null;
	recheckAt: number | null;
	/** Every upstream ref considered for monitoring; a structured `blocked_on` is the sole ref. */
	refs?: readonly string[];
	/** Resolved upstream item ids for `refs`, deduped in ref order. */
	upstreamIds?: readonly string[];
	/**
	 * Legacy prose park: the reason itself carries a leading `parked:` disposition and no
	 * structured park hold overrides it. Monitoring stays quiet; structured parked waits keep
	 * the paused/failed/missed alerts.
	 */
	parked?: boolean;
}

export type TrackerDependencyWaitState =
	| 'ready'
	| 'active'
	| 'missed'
	| 'failed'
	| 'paused'
	| 'parked'
	| 'stale'
	| 'pending'
	| 'unresolved';

export interface TrackerDependencyEvaluation {
	wait: TrackerDependencyWait;
	state: TrackerDependencyWaitState;
	upstream?: { id: string; status: string | null; title: string | null };
	/** Every resolved upstream row behind the wait, primary first. */
	upstreams?: readonly UpstreamWaitRow[];
	pausedReason?: string;
	liveRun?: TrackerListedRun;
	latestFinished?: TrackerListedRun;
}

export interface TrackerPendingGate {
	ref: string;
	status: string;
}

export interface UpstreamWaitRow extends TrackerScheduleFields {
	id: string;
	status: string | null;
	title: string | null;
	blocked_reason: string | null;
	ignored_until?: string | null;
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

/** Return any declared later-gate items that are unresolved or not yet done. */
export function pendingBlockedGates(
	database: SqliteDatabase,
	rawGates: string | readonly string[] | null | undefined
): TrackerPendingGate[] {
	const pending: TrackerPendingGate[] = [];
	for (const ref of parseBlockedGates(rawGates)) {
		const id = resolveUpstreamId(database, ref);
		if (!id) {
			pending.push({ ref, status: 'unresolved' });
			continue;
		}
		const row = database.prepare('SELECT status FROM items WHERE id = ?').get(id) as
			| { status: string | null }
			| undefined;
		if (row?.status !== 'done') pending.push({ ref, status: row?.status ?? 'open' });
	}
	return pending;
}

/** Format pending later-gate items for hold notes, alerts and launch refusals. */
export function formatPendingGates(pending: readonly TrackerPendingGate[]): string {
	return pending.map(({ ref, status }) => `${ref} (${status})`).join(', ');
}

/** Explain why an upstream item is paused, blocked or ignored without a live run. */
export function upstreamPausedReason(upstream: UpstreamWaitRow, now: number): string | undefined {
	if (upstream.status === 'blocked')
		return upstream.blocked_reason
			? `upstream is blocked (${upstream.blocked_reason})`
			: 'upstream is blocked';
	if (upstream.status === 'ignored') return 'upstream is ignored';
	const hold = trackerScheduleHold(upstream, now);
	return hold ? `upstream is paused (${describeTrackerScheduleHold(hold)})` : undefined;
}

const leadingWait = /^waiting on (?:item )?([a-z0-9]{6,10})\b/i;
const itemToken = /\b[a-z0-9]{6,10}\b/gi;
const parkedReason = /^\s*parked\s*:/i;
const failedOutcomes = new Set(['failed', 'abandoned', 'timed_out']);

/** Whether a block reason itself carries an explicit leading `parked:` disposition. */
export function isParkedBlockedReason(reason: string | null | undefined): boolean {
	return parkedReason.test(reason?.trim() ?? '');
}

/**
 * Every upstream ref of a blocked wait for monitoring: the structured `blocked_on` alone when
 * present (a superseded upstream named only in prose never joins), else the leading
 * `waiting on <id>` ref plus every item-shaped token in the reason, deduped in order. Legacy
 * multi-item reasons such as `parked: depends on <a> and <b>` therefore resolve every named
 * prerequisite; monitoring-only inference never writes structured wait fields or releases.
 */
export function blockedWaitRefs(item: TrackerDependencyWaitItem): string[] {
	const structured = item.blocked_on?.trim().toLowerCase();
	if (structured) return [structured];
	const reason = item.blocked_reason?.trim() ?? '';
	const refs: string[] = [];
	const seen = new Set<string>();
	const add = (ref: string | undefined) => {
		const normalized = ref?.toLowerCase();
		if (normalized && normalized !== item.id.toLowerCase() && !seen.has(normalized)) {
			seen.add(normalized);
			refs.push(normalized);
		}
	};
	add(leadingWait.exec(reason)?.[1]);
	for (const match of reason.matchAll(itemToken)) add(match[0]);
	return refs;
}

/** The primary upstream ref of a blocked wait: structured, else leading `waiting on`, else first token. */
export function blockedWaitRef(item: TrackerDependencyWaitItem): string | undefined {
	return blockedWaitRefs(item)[0];
}

/** An upstream triage has set aside: ignored, or blocked under its own explicit `parked:` disposition. */
export function isParkedUpstream(upstream: UpstreamWaitRow): boolean {
	return (
		upstream.status === 'ignored' ||
		(upstream.status === 'blocked' && isParkedBlockedReason(upstream.blocked_reason))
	);
}

/** The resolved upstreams of an evaluation that triage has set aside. */
export function parkedUpstreamsOf(evaluation: TrackerDependencyEvaluation): UpstreamWaitRow[] {
	return (evaluation.upstreams ?? []).filter(isParkedUpstream);
}

export interface DependencyWaitStateInput {
	wait: TrackerDependencyWait;
	allDone: boolean;
	parkedUpstream: boolean;
	pausedReason: string | undefined;
	liveRun: TrackerListedRun | undefined;
	latestFinished: TrackerListedRun | undefined;
	now: number;
}

function checkpointMissed(wait: TrackerDependencyWait, now: number): boolean {
	return wait.recheckAt !== null && now >= wait.recheckAt;
}

function primaryFailed(latestFinished: TrackerListedRun | undefined): boolean {
	return failedOutcomes.has(latestFinished?.outcome ?? '');
}

/** Every resolved upstream id of a wait, falling back to the primary ref for older wait literals. */
export function resolvedUpstreamIds(wait: TrackerDependencyWait): string[] {
	if (wait.upstreamIds?.length) return [...wait.upstreamIds];
	return wait.upstreamId ? [wait.upstreamId] : [];
}

/** The latest finished run by end time, then id. */
export function latestFinishedRun(runs: readonly TrackerListedRun[]): TrackerListedRun | undefined {
	return runs
		.filter((run) => run.state === 'finished')
		.sort(
			(left, right) =>
				(left.ended_at ?? left.queued_at ?? 0) - (right.ended_at ?? right.queued_at ?? 0) ||
				left.id - right.id
		)
		.at(-1);
}

/** One-line label for the latest finished upstream run. */
export function finishedRunLabel(run: TrackerListedRun | undefined): string {
	if (!run) return 'no upstream run yet';
	const reason = run.failure_reason ? `: ${run.failure_reason}` : '';
	return `latest run #${run.id} on ${run.node} ended ${run.outcome ?? 'finished'}${reason}`;
}

/** One-line label naming upstreams triage set aside, with their ignore-until dates when set. */
export function parkedUpstreamLabel(parked: readonly UpstreamWaitRow[]): string {
	if (!parked.length) return '';
	const named = parked.map((row) => {
		const until = row.ignored_until ? ` until ${row.ignored_until}` : '';
		return `${row.id.slice(0, 6)} (${row.status}${until})`;
	});
	return `upstream ${named.join(', ')} set aside by triage; `;
}

/**
 * Classify a wait: ready when every resolved upstream is done; missed once its checkpoint
 * passes; parked when the dependent itself carries an explicit legacy `parked:` disposition;
 * then the primary upstream's live, failed, paused or stale outcome.
 */
export function dependencyWaitState({
	wait,
	allDone,
	parkedUpstream,
	pausedReason,
	liveRun,
	latestFinished,
	now
}: DependencyWaitStateInput): TrackerDependencyWaitState {
	if (allDone) return 'ready';
	if (checkpointMissed(wait, now)) return 'missed';
	// An explicit prose park is the dependent's own disposition with its trigger in the reason:
	// no retro and no review alert, whatever the upstreams do next.
	if (wait.parked) return 'parked';
	if (liveRun) return 'active';
	if (primaryFailed(latestFinished)) return 'failed';
	if (parkedUpstream || pausedReason) return 'paused';
	return latestFinished ? 'stale' : 'pending';
}
