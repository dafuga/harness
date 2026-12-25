// @harness-uid u_bl6xl2h4a3
import { readChiefReview } from '../../../repositories/projects-sessions/tracker-operation-repository/chiefReviewFields';
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { trackerScheduleHold } from '../../../utils/projects-sessions/trackerScheduleHold';
import type { TrackerScheduleFields } from '../../../utils/projects-sessions/trackerScheduleHold.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerAlertAcknowledged } from './trackerCosAcknowledged';
import { getDetachedCheck } from './trackerDetachedChecks';
import { dependencyWaitFor, evaluateDependencyWait } from './trackerDependencyWaits';
import { overdueRecheckMs, recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import { stallAlertKind } from './trackerStallEvents';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import type { EscalationItemRow, EscalationSource } from './trackerOverdueRecheckEscalation.types';

const escalationSuffix = ':recheck-missed';
const dispositionPattern = /\bdisposition:\s*(?:productive|expected wait|stop and recover)\b/i;
const checkpointPattern = /\bcheckpoint\s*:/i;

/**
 * Escalate exactly once when a live-overdue alert's recheck deadline passes with no Chief of
 * Staff acknowledgement while its item is still in progress. A planned wait without a checkpoint
 * goes to its wait owner; unexplained idleness goes to a named backup owner and requires a
 * recorded disposition. Records an alert only: it never launches, stops, or answers, so the
 * live-session guard and approval fences stay untouched.
 */
export function escalateMissedOverdueRechecks(
	store: TrackerPersistenceService,
	alerts: readonly TrackerWatchdogAlert[],
	now: number
): void {
	const recorded = new Set(Object.keys(readWatchdogAlerts(store)));
	for (const source of escalationSources(store, alerts, now)) {
		if (recorded.has(source.key)) continue;
		recorded.add(source.key);
		const { alert, key } = source;
		recordWatchdogAlert(
			store,
			{
				itemId: alert.item_id,
				kind: 'overdue',
				key,
				host: alert.host,
				session: alert.session,
				identity: `${alert.identity}${escalationSuffix}`,
				reason: escalationReason(source)
			},
			now
		);
	}
}

function escalationReason({ alert, deadline, owner, planned, backup }: EscalationSource): string {
	const stop = `\`tracker stop ${alert.item_id.slice(0, 6)}\``;
	if (planned)
		return (
			`Overdue recheck missed: planned wait has no checkpoint by ` +
			`${new Date(deadline).toISOString()}. Owner: ${owner}. Record a checkpoint with pending ` +
			`PRs, queue/approval dependency, and next check time (checkpoint: ...), then recheck. ` +
			`Check the session, or end it with ${stop}. Missed alert: ${alert.reason}`
		);
	return (
		`Overdue recheck missed: no Chief of Staff acknowledgement by ` +
		`${new Date(deadline).toISOString()}. Owner: Chief of Staff. Backup owner: ${backup}. ` +
		`Record a disposition (disposition: productive, disposition: expected wait, or ` +
		`disposition: stop and recover). Check the session, or end it with ${stop}. ` +
		`Missed alert: ${alert.reason}`
	);
}

function escalationSources(
	store: TrackerPersistenceService,
	alerts: readonly TrackerWatchdogAlert[],
	now: number
): EscalationSource[] {
	const acknowledged = trackerAlertAcknowledged(store, now);
	const items = store.database.prepare('SELECT * FROM items WHERE id = ?');
	// A stall report covers its overdue twin (same delivery rule as the CoS round), so the pair
	// escalates once through the stall alert instead of twice.
	const coveredByStall = new Set(
		alerts
			.filter(({ kind }) => kind === stallAlertKind)
			.map(({ item_id, reason }) => `${item_id}:${reason.split(' · Retro ')[0]}`)
	);
	return alerts.flatMap((alert) => {
		const source = escalationSource(store, alert, { acknowledged, coveredByStall, items, now });
		return source ? [source] : [];
	});
}

function escalationSource(
	store: TrackerPersistenceService,
	alert: TrackerWatchdogAlert,
	{
		acknowledged,
		coveredByStall,
		items,
		now
	}: {
		acknowledged: (alert: TrackerWatchdogAlert) => boolean;
		coveredByStall: ReadonlySet<string>;
		items: { get(id: string): unknown };
		now: number;
	}
): EscalationSource | undefined {
	const { item_id: itemId, kind, identity } = alert;
	if (kind !== 'overdue' && kind !== stallAlertKind) return undefined;
	if (identity.endsWith(escalationSuffix)) return undefined;
	const deadline = recheckDeadline(alert, { acknowledged, coveredByStall, now });
	if (deadline === undefined) return undefined;
	const row = items.get(itemId) as EscalationItemRow | undefined;
	if (row?.status !== 'in_progress') return undefined;
	const outcome = recheckOutcome(store, row, alert, now);
	if (!outcome) return undefined;
	return {
		alert,
		deadline,
		key: `${itemId}:overdue-recheck-missed:${identity}`,
		...outcome
	};
}

function recheckDeadline(
	alert: TrackerWatchdogAlert,
	{
		acknowledged,
		coveredByStall,
		now
	}: {
		acknowledged: (alert: TrackerWatchdogAlert) => boolean;
		coveredByStall: ReadonlySet<string>;
		now: number;
	}
): number | undefined {
	const { item_id: itemId, kind, reason } = alert;
	if (kind === 'overdue' && coveredByStall.has(`${itemId}:${reason}`)) return undefined;
	const deadline = alert.at + overdueRecheckMs;
	return now < deadline || acknowledged(alert) ? undefined : deadline;
}

function recheckOutcome(
	store: TrackerPersistenceService,
	row: EscalationItemRow,
	alert: TrackerWatchdogAlert,
	now: number
): Pick<EscalationSource, 'owner' | 'planned' | 'backup'> | undefined {
	// An operator pause is preserved as-is: no checkpoint or disposition is demanded under it.
	if (scheduleHeld(row, now)) return undefined;
	const planned = plannedWait(store, row, now);
	const disposition = noteAfter(store, row.id, alert.at, dispositionPattern);
	const checkpoint = noteAfter(store, row.id, alert.at, checkpointPattern);
	if (disposition && (!planned || checkpoint)) return undefined;
	if (planned && checkpoint) return undefined;
	return {
		owner: planned ? planned.owner : 'Chief of Staff',
		planned: Boolean(planned),
		backup: planned ? undefined : backupOwner(row)
	};
}

function scheduleHeld(row: EscalationItemRow, now: number): boolean {
	const fields = { ...row, clocks: row.clocks ?? '{}' } as TrackerScheduleFields;
	return trackerScheduleHold(fields, now) !== null;
}

function waitOwner(row: EscalationItemRow): string {
	return [row.blocked_owner?.trim(), row.owner?.trim()].find(Boolean) ?? 'Chief of Staff';
}

function backupOwner(row: EscalationItemRow): string {
	const owner = row.owner?.trim();
	return owner && owner !== 'Chief of Staff' ? owner : 'Daniel';
}

type PlannedWait = { owner: string };

/** The explained wait behind a live run, when one is recorded: CI, approval, or a dependency. */
function plannedWait(
	store: TrackerPersistenceService,
	row: EscalationItemRow,
	now: number
): PlannedWait | undefined {
	return (
		detachedWait(store, row) ??
		answerWait(row) ??
		dependencyWait(store, row, now) ??
		recheckWait(row, now)
	);
}

function detachedWait(
	store: TrackerPersistenceService,
	row: EscalationItemRow
): PlannedWait | undefined {
	const detached = getDetachedCheck(store.database, row.id);
	return detached?.state === 'waiting' || detached?.state === 'held'
		? { owner: detached.owner }
		: undefined;
}

function answerWait(row: EscalationItemRow): PlannedWait | undefined {
	if (isTrackerAwaitingAnswer(row)) return { owner: waitOwner(row) };
	const review = readChiefReview(row.chief_review);
	return review && review.mode !== 'approved' ? { owner: waitOwner(row) } : undefined;
}

function dependencyWait(
	store: TrackerPersistenceService,
	row: EscalationItemRow,
	now: number
): PlannedWait | undefined {
	const wait = dependencyWaitFor(store.database, row);
	if (!wait?.upstreamId) return undefined;
	const evaluation = evaluateDependencyWait(store, wait, now);
	const active = ['active', 'awaiting-approval', 'ready'].includes(evaluation.state);
	const pending = evaluation.state === 'pending' && wait.recheckAt !== null && wait.recheckAt > now;
	return active || pending ? { owner: wait.owner ?? waitOwner(row) } : undefined;
}

function recheckWait(row: EscalationItemRow, now: number): PlannedWait | undefined {
	const recheck = row.blocked_recheck_at ? Date.parse(row.blocked_recheck_at) : NaN;
	return Number.isFinite(recheck) && recheck > now ? { owner: waitOwner(row) } : undefined;
}

function noteAfter(
	store: TrackerPersistenceService,
	itemId: string,
	at: number,
	pattern: RegExp
): boolean {
	const since = String(Math.floor(at) + 1).padStart(15, '0');
	const rows = store.database
		.prepare('SELECT text FROM item_notes WHERE item_id = ? AND hlc >= ?')
		.all(itemId, since) as { text: string }[];
	return rows.some(({ text }) => pattern.test(text));
}
