// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerAlertAcknowledged } from './trackerCosAcknowledged';
import { overdueRecheckMs, recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import { stallAlertKind } from './trackerStallEvents';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import { evidenceExcerpt, missedRecheckEvidence } from './trackerOverdueRecheckEvidence';
import type {
	EscalationSource,
	MissedRecheckEvidence,
	StoredNote
} from './trackerOverdueRecheckEscalation.types';

const escalationSuffix = ':recheck-missed';

/**
 * Escalate exactly once when a live-overdue recheck deadline passes with no Chief of Staff
 * acknowledgement while live or held work remains. The fallback case is retained until an
 * explicit disposition: later sweeps and later overdue alerts for the item add nothing.
 * Records an alert only: it never launches, stops, or answers, so held work keeps its
 * schedule hold until the owner decides.
 */
export function escalateMissedOverdueRechecks(
	store: TrackerPersistenceService,
	alerts: readonly TrackerWatchdogAlert[],
	now: number
): void {
	const stored = readWatchdogAlerts(store);
	const recorded = new Set(Object.keys(stored));
	const acknowledged = trackerAlertAcknowledged(store, now);
	const retained = new Set(
		Object.values(stored)
			.filter((alert) => alert.identity.endsWith(escalationSuffix) && !acknowledged(alert))
			.map(({ item_id }) => item_id)
	);
	for (const source of escalationSources(store, alerts, now)) {
		if (recorded.has(source.key) || retained.has(source.alert.item_id)) continue;
		recorded.add(source.key);
		retained.add(source.alert.item_id);
		recordWatchdogAlert(
			store,
			{
				itemId: source.alert.item_id,
				kind: 'overdue',
				key: source.key,
				host: source.alert.host,
				session: source.alert.session,
				identity: `${source.alert.identity}${escalationSuffix}`,
				reason: missedRecheckReason(source)
			},
			now
		);
	}
}

function missedRecheckReason({ alert, deadline, evidence }: EscalationSource): string {
	const checkpoint = noteEvidence('checkpoint', evidence.checkpoint);
	const activity = noteEvidence('last activity', evidence.lastActivity);
	return (
		`Overdue recheck missed: no Chief of Staff acknowledgement by ` +
		`${new Date(deadline).toISOString()}. Owner: Chief of Staff. ` +
		`Fallback case retained until an explicit disposition; nothing was relaunched or ended. ` +
		`Evidence: ${checkpoint}; liveness ${evidence.liveness.join('; ')}; ${activity}; ` +
		`hold ${evidence.holdText}. An explicit decision is required before ending or ` +
		`relaunching held work: check the session, or end it with ` +
		`\`tracker stop ${alert.item_id.slice(0, 6)}\`. Missed alert: ${alert.reason}`
	);
}

function noteEvidence(label: string, note: StoredNote | undefined): string {
	return note
		? `${label} ${new Date(note.at).toISOString()} (${evidenceExcerpt(note.text)})`
		: `${label} none recorded`;
}

function escalationSources(
	store: TrackerPersistenceService,
	alerts: readonly TrackerWatchdogAlert[],
	now: number
): EscalationSource[] {
	const acknowledged = trackerAlertAcknowledged(store, now);
	const evidenceByItem = new Map<string, MissedRecheckEvidence | undefined>();
	const evidenceFor = (itemId: string) => {
		if (!evidenceByItem.has(itemId))
			evidenceByItem.set(itemId, missedRecheckEvidence(store, itemId, now));
		return evidenceByItem.get(itemId);
	};
	// A stall report covers its overdue twin (same delivery rule as the CoS round), so the pair
	// escalates once through the stall alert instead of twice.
	const coveredByStall = new Set(
		alerts
			.filter(({ kind }) => kind === stallAlertKind)
			.map(({ item_id, reason }) => `${item_id}:${reason.split(' · Retro ')[0]}`)
	);
	return alerts.flatMap((alert) => {
		const source = escalationSource(alert, { acknowledged, coveredByStall, evidenceFor, now });
		return source ? [source] : [];
	});
}

function escalationSource(
	alert: TrackerWatchdogAlert,
	{
		acknowledged,
		coveredByStall,
		evidenceFor,
		now
	}: {
		acknowledged: (alert: TrackerWatchdogAlert) => boolean;
		coveredByStall: ReadonlySet<string>;
		evidenceFor: (itemId: string) => MissedRecheckEvidence | undefined;
		now: number;
	}
): EscalationSource | undefined {
	const { item_id: itemId, kind, reason, identity } = alert;
	if (kind !== 'overdue' && kind !== stallAlertKind) return undefined;
	if (identity.endsWith(escalationSuffix)) return undefined;
	if (kind === 'overdue' && coveredByStall.has(`${itemId}:${reason}`)) return undefined;
	const deadline = alert.at + overdueRecheckMs;
	if (now < deadline || acknowledged(alert)) return undefined;
	const evidence = evidenceFor(itemId);
	if (!evidence) return undefined;
	return { alert, deadline, evidence, key: `${itemId}:overdue-recheck-missed:${identity}` };
}
