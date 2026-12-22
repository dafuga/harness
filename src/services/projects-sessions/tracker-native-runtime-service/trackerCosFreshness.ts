// @harness-uid u_bl6xl2h4a3
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { isCosQuestion } from './trackerCosAlertKinds';
import { chiefReviewEmergency } from './trackerCosDelivery';
import { trackerCosInboxKinds } from './trackerCosInbox';
import { cosMessageVersioned, recordCosReceipts, unsentCosAlerts } from './trackerHostCos';
import { slotAlertKinds } from './trackerSlotInvariants';
import type { TrackerCosFolds, TrackerCosInboxQueue } from './trackerCosFreshness.types';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';

const hour = 60 * 60_000;
/** The pane is closed for ten hours overnight. A message that waited longer is history. */
const inboxLifetime = 12 * hour;
/**
 * Most senders add a note in the minutes after a message, as part of the same step. A note an hour
 * later is the item moving on, and daytime delivery takes less than that.
 */
const laterNote = hour;

/**
 * Sessions write to Chief of Staff faster than one pane takes messages, so a first-in-first-out
 * queue delivers every message late. Here a waiting message is retired once its item has moved
 * on or twelve hours have passed, and so is Tracker's notice of an undelivered answer. One item's
 * waiting messages go out as its newest, in the queue place of its oldest, and one text sent to
 * several items goes out once. Nothing is removed from the inbox listing.
 */
export function freshCosInbox(
	store: TrackerPersistenceService,
	alerts: readonly TrackerWatchdogAlert[],
	now: number
): TrackerCosInboxQueue {
	const waiting = new Set(unsentCosAlerts(store, alerts).map(({ id }) => id));
	const movedOn = itemMovedOn(store);
	const retired = alerts.filter(
		(alert) =>
			waiting.has(alert.id) &&
			(sessionMessage(alert) || answerNotice(alert)) &&
			(now - alert.at >= inboxLifetime || movedOn(alert))
	);
	const hidden = new Set(retired.map(({ id }) => id));
	const folds: TrackerCosFolds = new Map();
	for (const group of itemGroups(alerts.filter(({ id }) => !hidden.has(id)))) {
		const newest = group[group.length - 1];
		const older = group.filter(({ id, at }) => waiting.has(id) && at < newest.at);
		for (const { id } of older) hidden.add(id);
		// Chief of Staff has already read something newer from this item.
		if (!waiting.has(newest.id)) retired.push(...older);
		else if (older.length)
			folds.set(newest.id, {
				carrier: { ...newest, earlier: older.length, queued_at: older[0].at },
				older
			});
	}
	const current = () =>
		alerts
			.filter(({ id }) => !hidden.has(id))
			.map((alert) => folds.get(alert.id)?.carrier ?? alert);
	for (const { id } of foldSameText(
		current().filter(({ id }) => waiting.has(id)),
		folds
	))
		hidden.add(id);
	return { open: current(), retired, folded: [...folds.values()] };
}

/**
 * Related alerts across items go out once, in the queue place of the first, naming the other
 * items. The alerts it stands for are returned, and are receipted when the carrier is delivered.
 */
function foldSameText(waiting: readonly TrackerWatchdogAlert[], folds: TrackerCosFolds) {
	const groups = new Map<string, TrackerWatchdogAlert[]>();
	for (const alert of waiting.filter(combinable)) {
		const key = relatedAlertKey(alert);
		groups.set(key, [...(groups.get(key) ?? []), alert]);
	}
	const covered: TrackerWatchdogAlert[] = [];
	for (const group of groups.values()) {
		group.sort((a, b) => (a.queued_at ?? a.at) - (b.queued_at ?? b.at));
		const [first, ...rest] = group;
		const also = [
			...new Set(rest.map(({ item_id }) => item_id).filter((id) => id !== first.item_id))
		];
		if (!also.length) continue;
		const older = group.flatMap(({ id }) => folds.get(id)?.older ?? []);
		const earlier = group.reduce((sum, alert) => sum + (alert.earlier ?? 0), 0);
		for (const { id } of rest) folds.delete(id);
		folds.set(first.id, {
			carrier: { ...first, also, ...(earlier && { earlier }) },
			older: [...older, ...rest]
		});
		covered.push(...rest);
	}
	return covered;
}

const combinableAlertKinds = new Set([
	...trackerCosInboxKinds,
	'dependency-wait',
	'launch-queue-stuck',
	'launch-without-run',
	'session-stall',
	'quota-hold'
]);

function combinable(alert: TrackerWatchdogAlert): boolean {
	return alert.item_id !== 'unknown' && combinableAlertKinds.has(alert.kind);
}

function relatedAlertKey(alert: TrackerWatchdogAlert): string {
	const own = [alert.item_id, alert.item_id.slice(0, 6)]
		.map((part) => part.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
		.join('|');
	const normalized = alert.reason
		.trim()
		.toLowerCase()
		.replace(/\s+/g, ' ')
		.replace(new RegExp(`\\b(?:${own})\\b`, 'g'), '<item>')
		.replace(/·\s*retro\s+[a-z0-9]{6,10}\b/g, '· retro <id>')
		.replace(/\brun #\d+\b/g, 'run #<n>')
		.replace(/\bauto-[a-z0-9-]+-r\d+\b/g, 'auto-<run>')
		.replace(/\b(?:for|waiting)\s+\d+\s+(?:minutes?|mins?|hours?|hrs?)\b/g, 'waiting <duration>');
	const scope = slotAlertKinds.has(alert.kind) ? `${alert.host}\n` : '';
	return `${alert.kind}\n${scope}${normalized}`;
}

/** Once a carrier is delivered, the messages it stood for are delivered too. */
export function recordFoldedReceipts(
	store: TrackerPersistenceService,
	{ folded, open }: TrackerCosInboxQueue
): void {
	const delivered = folded.filter(({ carrier }) => !unsentCosAlerts(store, [carrier]).length);
	recordCosReceipts(
		store,
		delivered.flatMap(({ older }) => older),
		open
	);
}

/** @pure How a carrier tells Chief of Staff that earlier messages wait in the inbox. */
export function cosFoldedLabel({ earlier }: TrackerWatchdogAlert): string {
	return earlier ? `(+${earlier} earlier) ` : '';
}

/** Outage and security reports are delivered whatever happened to their item since. */
function sessionMessage({ kind, reason }: TrackerWatchdogAlert) {
	return trackerCosInboxKinds.has(kind) && !chiefReviewEmergency(kind, reason);
}

/**
 * Tracker's own notice that a recorded answer reached no session. It is raised once per run, so
 * it waits in the queue like a message and is dated by the same changes. The answer stays on the
 * item, and the next session's brief points to it.
 */
function answerNotice({ kind }: TrackerWatchdogAlert) {
	return kind === 'answer-delivery';
}

/** A message versioned by its text keeps its own receipt, and an unknown item has no others. */
function foldable(alert: TrackerWatchdogAlert) {
	return sessionMessage(alert) && !cosMessageVersioned(alert) && alert.item_id !== 'unknown';
}

/** Messages of one item, oldest first. An open decision is only replaced by a newer decision. */
function itemGroups(alerts: readonly TrackerWatchdogAlert[]): TrackerWatchdogAlert[][] {
	const groups = new Map<string, TrackerWatchdogAlert[]>();
	for (const alert of alerts.filter(foldable)) {
		const key = [alert.host, alert.item_id, alert.kind, isCosQuestion(alert)].join('\n');
		groups.set(key, [...(groups.get(key) ?? []), alert]);
	}
	return [...groups.values()].map((group) => group.sort((a, b) => a.at - b.at));
}

/**
 * True when the item changed status, started or resumed a run, or ended its last run since. A
 * later note counts too, unless the message asks something or the note is the watchdog's own.
 */
function itemMovedOn(store: TrackerPersistenceService) {
	const clocks = store.database.prepare('SELECT clocks FROM items WHERE id = ?');
	const notes = store.database.prepare(
		`SELECT 1 FROM item_notes WHERE item_id = ? AND hlc >= ? AND text NOT LIKE 'watchdog %' LIMIT 1`
	);
	const runs = new TrackerRunReadRepository(store.database, store.node);
	return (alert: TrackerWatchdogAlert): boolean => {
		const { item_id, at, reason } = alert;
		const asks = isCosQuestion(alert) || reason.includes('?');
		if (!asks && notes.get(item_id, String(at + laterNote).padStart(15, '0'))) return true;
		const row = clocks.get(item_id) as { clocks: string | null } | undefined;
		const { status } = JSON.parse(row?.clocks ?? '{}') as { status?: string };
		if (status && trackerClockMilliseconds(status) > at) return true;
		const history = runs.list({ itemId: item_id });
		if (history.some((run) => Math.max(run.started_at ?? 0, run.resumed_at ?? 0) > at)) return true;
		return (
			history.every(({ state }) => state === 'finished') &&
			history.some(({ ended_at }) => (ended_at ?? 0) > at)
		);
	};
}
