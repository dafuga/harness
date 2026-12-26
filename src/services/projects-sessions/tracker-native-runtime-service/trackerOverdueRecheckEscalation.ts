// @harness-uid u_bl6xl2h4a3
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import {
	formatHubMessageNote,
	hubMessageId
} from '../../../utils/projects-sessions/hubSessionMessages';
import { trackerScheduleHold } from '../../../utils/projects-sessions/trackerScheduleHold';
import type { TrackerScheduleFields } from '../../../utils/projects-sessions/trackerScheduleHold.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerAlertAcknowledged } from './trackerCosAcknowledged';
import { overdueRecheckMs, recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import { stallAlertKind, stallDigest } from './trackerStallEvents';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import type { EscalationSource } from './trackerOverdueRecheckEscalation.types';

const escalationSuffix = ':recheck-missed';

/**
 * Escalate exactly once when a live-overdue alert's recheck deadline passes with no Chief of
 * Staff acknowledgement while its item is still in progress. Only the original live run can receive the
 * fallback. Tracker never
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
					queueFallback(store, source) +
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
	if (!['overdue', stallAlertKind].includes(kind)) return undefined;
	if (identity.endsWith(escalationSuffix)) return undefined;
	if (kind === 'overdue' && coveredByStall.has(`${itemId}:${reason}`)) return undefined;
	const deadline = alert.at + overdueRecheckMs;
	if (now < deadline || acknowledged(alert)) return undefined;
	if (!reviewActive(status.get(itemId), now)) return undefined;
	return { alert, deadline, key: `${itemId}:overdue-recheck-missed:${identity}` };
}

// A replicated Hub message is pinned to the original run. Its host records delivery or refusal.
function queueFallback(store: TrackerPersistenceService, { alert, key }: EscalationSource) {
	const itemId = alert.item_id;
	const expectedRun = /^Run #(\d+)\b/.exec(alert.reason);
	const id = hubMessageId(itemId, stallDigest(key));
	const unavailable = 'No unique live run for fallback. ';
	if (!id || !expectedRun) return unavailable;
	const live = new TrackerRunReadRepository(store.database, store.node)
		.list({ itemId })
		.filter((run) => run.state === 'running' && run.ended_at === null);
	const [run] = live;
	if (
		live.length !== 1 ||
		String(run.id) !== expectedRun[1] ||
		!run.tmux ||
		run.node !== alert.host ||
		(run.started_at ?? Infinity) > alert.at
	)
		return unavailable;
	const target = { kind: 'run' as const, node: run.node, runId: run.id };
	const text = `Tracker overdue review ${id}. Chief of Staff missed the recheck. Report progress or the blocker and current ETA. Do not start another run.`;
	const marker = 'tracker_overdue_fallback:' + key;
	if (store.getMeta(marker) === null)
		store.appendLocal(
			{ itemId, fields: { 'note+': formatHubMessageNote(id, target, text) }, actor: 'Tracker' },
			() => store.writeMeta({ [marker]: id })
		);
	return `Fallback: run ${run.node}#${run.id}. Delivery reference ${id}. `;
}

export function reviewActive(value: unknown, now: number) {
	const row = value as
		| (TrackerScheduleFields & { status: string; deleted: number; resolved: number })
		| undefined;
	return (
		row?.status === 'in_progress' &&
		!row.deleted &&
		!Number(row.resolved) &&
		trackerScheduleHold({ ...row, clocks: row.clocks ?? '{}' }, now) === null
	);
}
