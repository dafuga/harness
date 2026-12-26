// @harness-uid u_bl6xl2h4a3
import { wallClockToEpochMs } from '../../../helpers/attention-timing/wallClockToEpochMs';
import { readChiefReview } from '../../../repositories/projects-sessions/tracker-operation-repository/chiefReviewFields';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import {
	trackerDateFormatter,
	trackerDateParts,
	trackerTimeZone
} from '../../../utils/projects-sessions/normalizeTrackerDue';
import { urgentWorkstreamAlertKind } from '../../../utils/projects-sessions/trackerWorkstream';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { isChiefReviewAlert, staleDispatchHeartbeatKind } from './trackerCosAlertKinds';
import { chiefReviewEmergency } from './trackerCosDelivery';
import { detachedCheckAlertKind } from './trackerDetachedChecks';
import { trackerCosInboxKinds } from './trackerCosInbox';
import { conditionReceiptKey, cosReceiptReference } from './trackerHostCos';
import { urgentQueueAlertKind } from './trackerHostWatchdogAlerts';
import { landingBlockerKind } from './trackerStallEvents';
import { slotAlertKinds } from './trackerSlotInvariants';
import type { TrackerAcknowledgementRow } from './trackerCosAcknowledged.types';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';

/** A leaked pane or idle run matters whatever its item says, for as long as it is observed. */
const slotKinds = new Set(['orphan', 'finished', ...slotAlertKinds]);
const closed = new Set<string | null>(['done', 'ignored']);
const hour = 60 * 60_000;
const lisbonClock = trackerDateFormatter(trackerTimeZone);
const resumeRequest = /\b(?:resum(?:e|ed|es|ing)|restart|retry|relaunch)\b/i;
const clearingNote =
	/^(?:\[[^\]]+\]\s*)?(?:resolved\b|unflagged\b|test(?: drill)? complete\b|(?:issue|alert|flag|drill) (?:cleared|resolved)\b)/i;

/**
 * True for an alert its item has already dealt with or that expired before delivery.
 * Uses synced item clocks, runs, notes, and scheduled deadlines.
 */
export function trackerAlertAcknowledged(
	store: TrackerPersistenceService,
	now: number = Date.now()
): (alert: TrackerWatchdogAlert) => boolean {
	const disposition = trackerAlertDisposition(store, now);
	return (alert) => Boolean(disposition(alert));
}

export function trackerAlertDisposition(store: TrackerPersistenceService, now: number) {
	const query = store.database.prepare(
		`SELECT status, resolved, answered_at, clocks, needs_daniel, deleted, priority, chief_review
		FROM items WHERE id = ?`
	);
	return (alert: TrackerWatchdogAlert): string | undefined => {
		if (store.getMeta(receiptKey(cosReceiptReference(alert))) !== null) return 'acknowledged';
		const row = query.get(alert.item_id) as TrackerAcknowledgementRow | undefined;
		if (now - alert.at > alertLifetime(alert, row?.priority)) return 'ttl-expired';
		return conditionChanged(store, alert, row, now);
	};
}

function alertLifetime({ kind, reason }: TrackerWatchdogAlert, priority?: string | null) {
	if (
		(trackerCosInboxKinds.has(kind) && !chiefReviewEmergency(kind, reason)) ||
		kind === 'answer-delivery'
	)
		return Infinity;
	const urgent =
		priority === 'urgent' ||
		kind === urgentQueueAlertKind ||
		kind === staleDispatchHeartbeatKind ||
		kind === urgentWorkstreamAlertKind ||
		chiefReviewEmergency(kind, reason);
	return (urgent ? 24 : 2) * hour;
}

function conditionChanged(
	store: TrackerPersistenceService,
	alert: TrackerWatchdogAlert,
	row: TrackerAcknowledgementRow | undefined,
	now: number
) {
	const { at, kind, reason, identity } = alert;
	if (slotKinds.has(kind) || kind.startsWith('credential exposure')) return undefined;
	const request = isChiefReviewAlert(kind)
		? currentReviewRequest(row?.chief_review, identity)
		: reason;
	if (request === undefined) return 'review-changed';
	if (now >= scheduledAlertDeadline(request, at)) return 'time-window-passed';
	if (!row) return undefined;
	return itemChange(alert, row) ?? supersedingActivity(store, alert);
}

function currentReviewRequest(raw: string | null | undefined, identity: string) {
	const review = readChiefReview(raw);
	if (review?.generation !== identity || review.mode === 'approved') return undefined;
	return String(review.fields.question ?? review.fields.blocked_reason ?? '');
}

function itemChange({ kind, reason, at }: TrackerWatchdogAlert, row: TrackerAcknowledgementRow) {
	if (row.deleted) return 'item-deleted';
	if (kind === urgentWorkstreamAlertKind) return closed.has(row.status) ? 'item-closed' : undefined;
	if (kind === 'answer-delivery') return closed.has(row.status) ? 'item-closed' : undefined;
	if (trackerCosInboxKinds.has(kind) && !chiefReviewEmergency(kind, reason))
		return at < acknowledgedAt(row, false) ? 'item-changed' : undefined;
	return at < acknowledgedAt(row, isChiefReviewAlert(kind)) ? 'item-changed' : undefined;
}

function supersedingActivity(store: TrackerPersistenceService, alert: TrackerWatchdogAlert) {
	const { item_id: id, kind, reason, at } = alert;
	if (trackerCosInboxKinds.has(kind) && !chiefReviewEmergency(kind, reason)) return undefined;
	if (watchesRunRestart(alert) && startedNewRun(store, id, at)) return 'newer-run';
	if (!isChiefReviewAlert(kind) && clearedInNotes(store, alert)) return 'newer-note';
	return undefined;
}

function watchesRunRestart({ kind, reason, session }: TrackerWatchdogAlert): boolean {
	return (
		Boolean(session) ||
		kind === detachedCheckAlertKind ||
		kind === 'answer-delivery' ||
		resumeRequest.test(reason) ||
		kind.includes('launch') ||
		kind === 'idle' ||
		kind === 'overdue'
	);
}

function acknowledgedAt(row: TrackerAcknowledgementRow, heldReview: boolean) {
	const { status, resolved, answered_at, clocks, needs_daniel } = row;
	const changed = JSON.parse(clocks ?? '{}') as Record<string, string | undefined>;
	const stamps = [
		closed.has(status) && changed.status,
		!heldReview && Number(resolved) === 1 && changed.resolved,
		!heldReview && answered_at && changed.answered_at,
		!heldReview && !needs_daniel && changed.needs_daniel
	];
	return Math.max(0, ...stamps.map((stamp) => (stamp ? trackerClockMilliseconds(stamp) : 0)));
}

function startedNewRun(store: TrackerPersistenceService, id: string, at: number) {
	const { database } = store;
	return ['runs', 'remote_runs'].some((table) => {
		if (
			!database.prepare("SELECT 1 FROM sqlite_schema WHERE name = ? AND type = 'table'").get(table)
		)
			return false;
		return Boolean(
			database
				.prepare(
					`SELECT 1 FROM ${table} WHERE item_id = ? AND (started_at > ? OR resumed_at > ?) LIMIT 1`
				)
				.get(id, at, at)
		);
	});
}

function clearedInNotes(
	store: TrackerPersistenceService,
	{ item_id: id, at, identity, kind }: TrackerWatchdogAlert
) {
	const notes = store.database
		.prepare('SELECT text FROM item_notes WHERE item_id = ? AND hlc >= ?')
		.all(id, String(Math.floor(at) + 1).padStart(15, '0')) as { text: string }[];
	const pr = kind === landingBlockerKind ? /^pr-(\d+):/.exec(identity)?.[1] : undefined;
	return notes.some(
		({ text }) => clearingNote.test(text) || (pr && text.startsWith(`Merged #${pr} `))
	);
}

function scheduledAlertDeadline(reason: string, raisedAt: number): number {
	const schedule = /\b(?:resume|restart|retry|relaunch|check|run)\s+(?:by|at)\s+(\S+)/i.exec(
		reason
	);
	if (!schedule) return Infinity;
	const time = /^[0-2]\d:[0-5]\d\b/.exec(schedule[1])?.[0];
	if (!time) {
		const iso = /^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})/i.exec(schedule[1])?.[0];
		const parsed = iso ? Date.parse(iso) : NaN;
		return Number.isFinite(parsed) ? parsed : Infinity;
	}
	const [hh, mm] = time.split(':').map(Number);
	if (hh > 23) return Infinity;
	const tail = reason.slice(schedule.index + schedule[0].length);
	const zone = /^\s+UTC\b/i.test(tail) ? 'UTC' : trackerTimeZone;
	const clock = zone === trackerTimeZone ? lisbonClock : trackerDateFormatter(zone);
	const { year, month, day } = trackerDateParts(raisedAt, clock);
	const nextDay = /^\s+tomorrow\b/i.test(tail);
	return wallClockToEpochMs(
		{ year, month, day: day + Number(nextDay), hour: hh, minute: mm },
		zone
	);
}

/** Manual acknowledgement is independent of the bounded delivery receipt cache. */
export function acknowledgeCosReceipt(
	store: TrackerPersistenceService,
	reference: string,
	alerts: readonly TrackerWatchdogAlert[]
): boolean {
	const key = receiptKey(reference);
	if (store.getMeta(key) !== null) return true;
	const alert = alerts.find((entry) => cosReceiptReference(entry) === reference);
	if (!alert) return false;
	const persist = () =>
		store.writeMeta({ [key]: '1', [conditionReceiptKey(alert)]: 'acknowledged' });
	if (alert.kind === landingBlockerKind || alert.identity.endsWith(':recheck-missed')) {
		const subject =
			alert.kind === landingBlockerKind ? alert.reason.split('.')[0] : 'Missed overdue recheck';
		store.appendLocal(
			{
				itemId: alert.item_id,
				fields: { 'note+': `${subject} acknowledged by Chief of Staff (${reference}).` }
			},
			persist
		);
	} else persist();
	return true;
}

function receiptKey(reference: string) {
	return `watchdog_cos_ack:${reference}`;
}
