// @harness-uid u_bl6xl2h4a3
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import {
	trackerDateFormatter,
	trackerDateParts,
	trackerTimeZone
} from '../../../utils/projects-sessions/normalizeTrackerDue';
import { wallClockToEpochMs } from '../../../helpers/attention-timing/wallClockToEpochMs';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { readChiefReview } from '../../../repositories/projects-sessions/tracker-operation-repository/chiefReviewFields';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { pendingAnswers } from './trackerAnswerDelivery';
import {
	isChiefReviewAlert,
	isCosQuestion,
	staleDispatchHeartbeatKind
} from './trackerCosAlertKinds';
import { chiefReviewEmergency } from './trackerCosDelivery';
import { conditionReceiptKey, cosReceiptReference } from './trackerHostCos';
import { urgentQueueAlertKind } from './trackerHostWatchdogAlerts';
import { slotAlertKinds } from './trackerSlotInvariants';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import type { TrackerAcknowledgementRow } from './trackerCosAcknowledged.types';

/** A leaked pane or idle run matters whatever its item says, for as long as it is observed. */
const slotKinds = new Set(['orphan', 'finished', ...slotAlertKinds]);
const closed = new Set<string | null>(['done', 'ignored']);
const hour = 60 * 60_000;
const lisbonClock = trackerDateFormatter(trackerTimeZone);
const resumeRequest = /\b(?:resume|restart|retry|relaunch)\b/i;
const clearingNote =
	/^(?:\[[^\]]+\]\s*)?(?:resolved\b|unflagged\b|test(?: drill)? complete\b|(?:issue|alert|flag|drill) (?:cleared|resolved)\b)/i;

/**
 * True for an alert its item has already dealt with: the item was finished, ignored, resolved or
 * answered after the alert was raised. A later alert on the same item is new and still goes out.
 * The times are the item's synced clocks, so an acknowledgement on any computer counts.
 */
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
	const urgent =
		priority === 'urgent' ||
		kind === urgentQueueAlertKind ||
		kind === staleDispatchHeartbeatKind ||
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
	if (supersededByFinishedRun(store, alert, row)) return 'run-superseded';
	return itemChange(store, alert, row) ?? supersedingActivity(store, alert);
}

function supersededByFinishedRun(
	store: TrackerPersistenceService,
	alert: TrackerWatchdogAlert,
	row: TrackerAcknowledgementRow
) {
	const { kind, reason, host, item_id, at } = alert;
	if (
		kind !== 'alert' ||
		row.needs_daniel ||
		row.chief_review ||
		isCosQuestion(alert) ||
		chiefReviewEmergency(kind, reason)
	)
		return false;
	const runs = new TrackerRunReadRepository(store.database, store.node).list({ itemId: item_id });
	return runs.some(
		({ node, state, outcome, started_at, ended_at }) =>
			node === host &&
			state === 'finished' &&
			started_at != null &&
			started_at <= at &&
			ended_at != null &&
			at < ended_at &&
			(outcome === 'blocked' ||
				runs.some(({ started_at: next }) => next != null && next >= ended_at))
	);
}

function currentReviewRequest(raw: string | null | undefined, identity: string) {
	const review = readChiefReview(raw);
	if (review?.generation !== identity || review.mode === 'approved') return undefined;
	return String(review.fields.question ?? review.fields.blocked_reason ?? '');
}

function itemChange(
	store: TrackerPersistenceService,
	{ item_id: id, kind, identity, at }: TrackerWatchdogAlert,
	row: TrackerAcknowledgementRow
) {
	if (row.deleted) return 'item-deleted';
	if (kind === 'answer-delivery') {
		if (closed.has(row.status)) return 'item-closed';
		if (!pendingAnswers(store, id).some(({ generation }) => generation === identity))
			return 'answer-delivered-or-replaced';
	} else if (at < acknowledgedAt(row, isChiefReviewAlert(kind))) return 'item-changed';
	return undefined;
}

function supersedingActivity(
	store: TrackerPersistenceService,
	{ item_id: id, kind, reason, session, at }: TrackerWatchdogAlert
) {
	if (
		(kind === 'answer-delivery' ||
			session ||
			resumeRequest.test(reason) ||
			kind.includes('launch')) &&
		startedNewRun(store, id, at)
	)
		return 'newer-run';
	if (!isChiefReviewAlert(kind) && clearedInNotes(store, id, at)) return 'newer-note';
	return undefined;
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
					`SELECT 1 FROM ${table} WHERE item_id = ?
			AND (started_at > ? OR resumed_at > ?) LIMIT 1`
				)
				.get(id, at, at)
		);
	});
}

function clearedInNotes(store: TrackerPersistenceService, id: string, at: number) {
	const notes = store.database
		.prepare('SELECT text FROM item_notes WHERE item_id = ? AND hlc >= ?')
		.all(id, String(Math.floor(at) + 1).padStart(15, '0')) as { text: string }[];
	return notes.some(({ text }) => clearingNote.test(text));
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
	const [hour, minute] = time.split(':').map(Number);
	if (hour > 23) return Infinity;
	const zone = /^\s+UTC\b/i.test(reason.slice(schedule.index + schedule[0].length))
		? 'UTC'
		: trackerTimeZone;
	const { year, month, day } = trackerDateParts(
		raisedAt,
		zone === trackerTimeZone ? lisbonClock : trackerDateFormatter(zone)
	);
	const nextDay = /^\s+tomorrow\b/i.test(reason.slice(schedule.index + schedule[0].length));
	return wallClockToEpochMs({ year, month, day: day + Number(nextDay), hour, minute }, zone);
}

/** Manual acknowledgement is independent of the bounded delivery receipt cache. */
export function acknowledgeCosReceipt(
	store: TrackerPersistenceService,
	reference: string,
	alerts: readonly TrackerWatchdogAlert[]
): boolean {
	const key = receiptKey(reference);
	if (store.getMeta(key) !== null) return true;
	const alert = alerts.find((alert) => cosReceiptReference(alert) === reference);
	if (!alert) return false;
	store.writeMeta({ [key]: '1', [conditionReceiptKey(alert)]: 'acknowledged' });
	return true;
}

function receiptKey(reference: string) {
	return `watchdog_cos_ack:${reference}`;
}
