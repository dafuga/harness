// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerAlertDisposition } from './trackerCosAcknowledged';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import { saveRecovery } from './trackerRecoveryFlag';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import type { TrackerRecoveryState } from './trackerSessionRecovery.types';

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
	const blocked = store.database.prepare("SELECT 1 FROM items WHERE id = ? AND status = 'blocked'");
	for (const alert of alerts) {
		if (alert.kind !== 'recovery-failed' || alert.identity.endsWith(escalationSuffix)) continue;
		const key = `tracker_session_recovery:${alert.item_id}`;
		const due = dueFallback(readRecoveryState(store, key), alert.identity, now);
		if (!due || disposition(alert) || !blocked.get(alert.item_id)) continue;
		const { state, fallback } = due;
		const escalationKey = `${alert.item_id}:recovery-recheck-missed:${alert.identity}`;
		if (recorded.has(escalationKey)) continue;
		recorded.add(escalationKey);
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
					`Recovery recheck missed: no ${fallback.owner} acknowledgement by ${deadline}. ` +
					`Owner: ${fallback.owner}. Inspect the blocked recovery and unblock or resolve the item. ` +
					`Missed alert: ${alert.reason}`,
				persist: () => saveRecovery(store, key, escalated)
			},
			now
		);
	}
}

function dueFallback(state: TrackerRecoveryState | null, identity: string, now: number) {
	const fallback = state?.fallback;
	if (!state || fallback?.state !== 'active' || fallback.identity !== identity) return null;
	return now >= fallback.recheckAt ? { state, fallback } : null;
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
