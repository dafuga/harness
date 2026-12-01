// @harness-uid u_bl6xl2h4a3
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { isCosQuestion } from './trackerCosAlertKinds';
import { chiefReviewEmergency } from './trackerCosDelivery';
import { trackerCosInboxKinds } from './trackerCosInbox';
import { cosMessageVersioned, recordCosReceipts, unsentCosAlerts } from './trackerHostCos';
import type { TrackerCosInboxQueue } from './trackerCosFreshness.types';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';

/** The pane is closed for ten hours overnight. A message that waited longer is history. */
const inboxLifetime = 12 * 60 * 60_000;

/**
 * Sessions write to Chief of Staff faster than one pane takes messages, so a first-in-first-out
 * queue delivers every message late. Here a waiting message is retired once its item has moved
 * on or twelve hours have passed. One item's waiting messages go out as its newest, in the queue
 * place of its oldest. Nothing is removed from the inbox listing.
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
			sessionMessage(alert) &&
			(now - alert.at >= inboxLifetime || movedOn(alert))
	);
	const hidden = new Set(retired.map(({ id }) => id));
	const folded: TrackerCosInboxQueue['folded'] = [];
	for (const group of itemGroups(alerts.filter(({ id }) => !hidden.has(id)))) {
		const newest = group[group.length - 1];
		const older = group.filter(({ id, at }) => waiting.has(id) && at < newest.at);
		for (const { id } of older) hidden.add(id);
		// Chief of Staff has already read something newer from this item.
		if (!waiting.has(newest.id)) retired.push(...older);
		else if (older.length)
			folded.push({
				carrier: { ...newest, earlier: older.length, queued_at: older[0].at },
				older
			});
	}
	const carriers = new Map(folded.map(({ carrier }) => [carrier.id, carrier]));
	const open = alerts
		.filter(({ id }) => !hidden.has(id))
		.map((alert) => carriers.get(alert.id) ?? alert);
	return { open, retired, folded };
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
 * Messages of one item, oldest first. An open decision is only replaced by a newer decision, and
 * a message versioned by its text keeps its own receipt.
 */
function itemGroups(alerts: readonly TrackerWatchdogAlert[]): TrackerWatchdogAlert[][] {
	const groups = new Map<string, TrackerWatchdogAlert[]>();
	for (const alert of alerts) {
		if (!sessionMessage(alert) || cosMessageVersioned(alert) || alert.item_id === 'unknown')
			continue;
		const key = [alert.host, alert.item_id, alert.kind, isCosQuestion(alert)].join('\n');
		groups.set(key, [...(groups.get(key) ?? []), alert]);
	}
	return [...groups.values()].map((group) => group.sort((a, b) => a.at - b.at));
}

/** True when the item changed status, started or resumed a run, or ended its last run since. */
function itemMovedOn(store: TrackerPersistenceService) {
	const clocks = store.database.prepare('SELECT clocks FROM items WHERE id = ?');
	const runs = new TrackerRunReadRepository(store.database, store.node);
	return ({ item_id, at }: TrackerWatchdogAlert): boolean => {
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
