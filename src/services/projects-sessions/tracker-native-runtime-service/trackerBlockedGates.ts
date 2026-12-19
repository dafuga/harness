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
	| 'paused'
	| 'stale'
	| 'pending'
	| 'unresolved';

export interface TrackerDependencyEvaluation {
	wait: TrackerDependencyWait;
	state: TrackerDependencyWaitState;
	upstream?: { id: string; status: string | null; title: string | null };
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
