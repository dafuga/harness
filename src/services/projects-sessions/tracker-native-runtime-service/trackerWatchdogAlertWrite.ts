// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import { readCachedWatchdogAlert, writeWatchdogAlerts } from './watchdogAlertsCache';
import { watchdogAlertJournalFields } from './trackerStallEvents';

/** Drop alerts of one kind that are no longer active; returns the alerts as they were. */
export function retainLaunchAlerts(
	store: TrackerPersistenceService,
	kind: string,
	active: Set<string>
) {
	const previous = readWatchdogAlerts(store);
	const retained = Object.entries(previous).filter(
		([key, alert]) => alert.kind !== kind || active.has(key)
	);
	if (retained.length !== Object.keys(previous).length)
		writeWatchdogAlerts(store, Object.fromEntries(retained));
	return previous;
}

export function clearStartupAlert(
	store: TrackerPersistenceService,
	{ id, clearQuestion }: { id: string; clearQuestion: boolean }
): void {
	const alerts = readWatchdogAlerts(store);
	delete alerts[`${id}:startup`];
	const persist = () => writeWatchdogAlerts(store, alerts);
	if (clearQuestion)
		store.appendLocal({ itemId: id, fields: { needs_daniel: 0, question: null } }, persist);
	else persist();
}

/**
 * Record one alert on the Chief of Staff channel (`needs-attention` and the CoS tick), with a note
 * on the item. It never asks Daniel. An alert that must stop relaunches blocks the item instead.
 */
export function recordWatchdogAlert(
	store: TrackerPersistenceService,
	input: {
		itemId: string;
		kind: string;
		reason: string;
		identity: string;
		session?: string | null;
		key?: string;
		host?: string;
		localOnly?: boolean;
		persist?: () => void;
	},
	at: number,
	hold?: string
): void {
	const { itemId, kind, reason, identity, session, localOnly } = input;
	const key = input.key ?? `${itemId}:${kind}`;
	const current = readCachedWatchdogAlert(store, key);
	if (current?.identity === identity && current?.reason === reason) return;
	const alert = {
		id: `${store.node}:${key}:${at}`,
		item_id: itemId,
		kind,
		host: input.host ?? store.node,
		session,
		reason,
		identity,
		at
	};
	const fields = {
		'note+': `watchdog ${kind}: ${reason}`,
		...watchdogAlertJournalFields(kind, reason, identity, session),
		...(hold && { status: 'blocked', blocked_reason: hold })
	};
	const persist = () => {
		writeWatchdogAlerts(store, { ...readWatchdogAlerts(store), [key]: alert });
		input.persist?.();
	};
	if (localOnly) persist();
	else store.appendLocal({ itemId, fields }, persist);
}
