// @harness-uid u_bl6xl2h4a3
import { trackerScheduleHold } from '../../../utils/projects-sessions/trackerScheduleHold';
import type { TrackerScheduleFields } from '../../../utils/projects-sessions/trackerScheduleHold.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerAlertAcknowledged } from './trackerCosAcknowledged';
import { overdueRecheckMs, recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import { stallAlertKind } from './trackerStallEvents';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import type { EscalationSource } from './trackerOverdueRecheckEscalation.types';

const escalationSuffix = ':recheck-missed';

/**
 * Escalate exactly once when a live-overdue alert's recheck deadline passes with no Chief of
 * Staff acknowledgement while its item is still in progress. Records an alert only: it never
 * launches, stops, or answers, so the live-session guard and approval fences stay untouched.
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
		const { alert, key, deadline } = source;
		recordWatchdogAlert(
			store,
			{
				itemId: alert.item_id,
				kind: 'overdue',
				key,
				host: alert.host,
				session: alert.session,
				identity: `${alert.identity}${escalationSuffix}`,
				reason:
					`Overdue recheck missed: no Chief of Staff acknowledgement by ` +
					`${new Date(deadline).toISOString()}. Owner: Chief of Staff. ` +
					`Check the session, or end it with \`tracker stop ${alert.item_id.slice(0, 6)}\`. ` +
					`Missed alert: ${alert.reason}`
			},
			now
		);
	}
}

function escalationSources(
	store: TrackerPersistenceService,
	alerts: readonly TrackerWatchdogAlert[],
	now: number
): EscalationSource[] {
	const acknowledged = trackerAlertAcknowledged(store, now);
	const status = store.database.prepare('SELECT * FROM items WHERE id = ?');
	// A stall report covers its overdue twin (same delivery rule as the CoS round), so the pair
	// escalates once through the stall alert instead of twice.
	const coveredByStall = new Set(
		alerts
			.filter(({ kind }) => kind === stallAlertKind)
			.map(({ item_id, reason }) => `${item_id}:${reason.split(' · Retro ')[0]}`)
	);
	return alerts.flatMap((alert) => {
		const source = escalationSource(alert, { acknowledged, coveredByStall, status, now });
		return source ? [source] : [];
	});
}

function escalationSource(
	alert: TrackerWatchdogAlert,
	{
		acknowledged,
		coveredByStall,
		status,
		now
	}: {
		acknowledged: (alert: TrackerWatchdogAlert) => boolean;
		coveredByStall: ReadonlySet<string>;
		status: { get(id: string): unknown };
		now: number;
	}
): EscalationSource | undefined {
	const { item_id: itemId, kind, reason, identity } = alert;
	if (kind !== 'overdue' && kind !== stallAlertKind) return undefined;
	if (identity.endsWith(escalationSuffix)) return undefined;
	if (kind === 'overdue' && coveredByStall.has(`${itemId}:${reason}`)) return undefined;
	const deadline = alert.at + overdueRecheckMs;
	if (now < deadline || acknowledged(alert)) return undefined;
	const row = status.get(itemId) as
		| (TrackerScheduleFields & { status: string; clocks?: string | null })
		| undefined;
	if (row?.status !== 'in_progress') return undefined;
	if (trackerScheduleHold({ ...row, clocks: row.clocks ?? '{}' }, now) !== null) return undefined;
	return { alert, deadline, key: `${itemId}:overdue-recheck-missed:${identity}` };
}
