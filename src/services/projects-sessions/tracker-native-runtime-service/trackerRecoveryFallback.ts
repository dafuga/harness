// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerAlertDisposition } from './trackerCosAcknowledged';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import { saveRecovery } from './trackerRecoveryFlag';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import type { TrackerRecoveryFallback, TrackerRecoveryState } from './trackerSessionRecovery.types';

const escalationSuffix = ':recheck-missed';

/**
 * Escalate once when a blocked recovery alert's recheck deadline passes without acknowledgement
 * or unblock. Checks alert disposition separately from delivery emission.
 */
export function escalateMissedRecoveryRechecks(
	store: TrackerPersistenceService,
	alerts: readonly TrackerWatchdogAlert[],
	now: number
): void {
	const recorded = new Set(Object.keys(readWatchdogAlerts(store)));
	const disposition = trackerAlertDisposition(store, now);
	const status = store.database.prepare('SELECT status FROM items WHERE id = ?');
	for (const alert of alerts) {
		const due = dueRecoveryEscalation(store, alert, { recorded, disposition, status, now });
		if (!due) continue;
		recorded.add(due.escalationKey);
		recordMissedRecoveryEscalation(store, alert, due, now);
	}
}

function dueRecoveryEscalation(
	store: TrackerPersistenceService,
	alert: TrackerWatchdogAlert,
	context: {
		recorded: ReadonlySet<string>;
		disposition: (alert: TrackerWatchdogAlert) => string | undefined;
		status: { get(id: string): unknown };
		now: number;
	}
): {
	key: string;
	escalationKey: string;
	state: TrackerRecoveryState;
	fallback: TrackerRecoveryFallback;
} | null {
	if (alert.kind !== 'recovery-failed' || alert.identity.endsWith(escalationSuffix)) return null;
	const key = `tracker_session_recovery:${alert.item_id}`;
	const state = readRecoveryState(store, key);
	const fallback = activeFallback(state, alert.identity);
	if (!fallback || context.now < fallback.recheckAt || context.disposition(alert)) return null;
	const row = context.status.get(alert.item_id) as { status: string } | undefined;
	const escalationKey = `${alert.item_id}:recovery-recheck-missed:${alert.identity}`;
	if (row?.status !== 'blocked' || context.recorded.has(escalationKey)) return null;
	return { key, escalationKey, state: state!, fallback };
}

function activeFallback(state: TrackerRecoveryState | null, identity: string) {
	const fallback = state?.fallback;
	return fallback?.state === 'active' && fallback.identity === identity ? fallback : null;
}

function recordMissedRecoveryEscalation(
	store: TrackerPersistenceService,
	alert: TrackerWatchdogAlert,
	{
		key,
		escalationKey,
		state,
		fallback
	}: {
		key: string;
		escalationKey: string;
		state: TrackerRecoveryState;
		fallback: TrackerRecoveryFallback;
	},
	now: number
) {
	const deadline = new Date(fallback.recheckAt).toISOString();
	const escalated = { ...state, fallback: { ...fallback, state: 'escalated' as const } };
	recordWatchdogAlert(
		store,
		{
			itemId: alert.item_id,
			kind: 'recovery-failed',
			key: escalationKey,
			host: alert.host,
			session: alert.session,
			identity: `${alert.identity}${escalationSuffix}`,
			reason:
				`Recovery recheck missed: no Chief of Staff acknowledgement by ${deadline}. ` +
				`Owner: ${fallback.owner}. Inspect the blocked recovery and unblock or resolve the item. ` +
				`Missed alert: ${alert.reason}`,
			persist: () => saveRecovery(store, key, escalated)
		},
		now
	);
}

function readRecoveryState(
	store: TrackerPersistenceService,
	key: string
): TrackerRecoveryState | null {
	const raw = store.getMeta(key);
	if (!raw) return null;
	try {
		return JSON.parse(raw) as TrackerRecoveryState;
	} catch {
		return null;
	}
}
