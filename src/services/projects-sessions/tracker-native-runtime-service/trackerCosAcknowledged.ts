// @harness-uid u_bl6xl2h4a3
import { urgentWorkstreamAlertKind } from '../../../utils/projects-sessions/trackerWorkstream';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { cosReceiptReference } from './trackerHostCos';
import { slotAlertKinds } from './trackerSlotInvariants';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import type { TrackerAcknowledgementRow } from './trackerCosAcknowledged.types';

/** A leaked pane or idle run matters whatever its item says, for as long as it is observed. */
const slotKinds = new Set(['orphan', 'finished', ...slotAlertKinds]);
/** Held asks follow their own review state, and an exposed credential follows its rotation item. */
const ownState = /^(?:chief-|credential exposure)/;
const closed = new Set<string | null>(['done', 'ignored']);

/**
 * True for an alert its item has already dealt with: the item was finished, ignored, resolved or
 * answered after the alert was raised. A later alert on the same item is new and still goes out.
 * The times are the item's synced clocks, so an acknowledgement on any computer counts.
 */
export function trackerAlertAcknowledged(
	store: TrackerPersistenceService
): (alert: TrackerWatchdogAlert) => boolean {
	const query = store.database.prepare(
		'SELECT status, resolved, answered_at, clocks FROM items WHERE id = ?'
	);
	return (alert) => {
		if (store.getMeta(receiptKey(cosReceiptReference(alert))) !== null) return true;
		const { item_id, kind, at } = alert;
		if (kind === urgentWorkstreamAlertKind || slotKinds.has(kind) || ownState.test(kind))
			return false;
		const row = query.get(item_id) as TrackerAcknowledgementRow | undefined;
		// A tie is delivered: repeating an alert costs less than losing one.
		return Boolean(row && at < acknowledgedAt(row));
	};
}

function acknowledgedAt({ status, resolved, answered_at, clocks }: TrackerAcknowledgementRow) {
	const changed = JSON.parse(clocks ?? '{}') as Record<string, string | undefined>;
	const stamps = [
		closed.has(status) && changed.status,
		Number(resolved) === 1 && changed.resolved,
		answered_at && changed.answered_at
	];
	return Math.max(0, ...stamps.map((stamp) => (stamp ? trackerClockMilliseconds(stamp) : 0)));
}

/** Manual acknowledgement is independent of the bounded delivery receipt cache. */
export function acknowledgeCosReceipt(
	store: TrackerPersistenceService,
	reference: string,
	alerts: readonly TrackerWatchdogAlert[]
): boolean {
	const key = receiptKey(reference);
	if (store.getMeta(key) !== null) return true;
	if (!alerts.some((alert) => cosReceiptReference(alert) === reference)) return false;
	store.writeMeta({ [key]: '1' });
	return true;
}

function receiptKey(reference: string) {
	return `watchdog_cos_ack:${reference}`;
}
