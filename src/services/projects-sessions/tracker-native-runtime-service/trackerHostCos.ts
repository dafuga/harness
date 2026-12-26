// @harness-uid u_bl6xl2h4a3
import { createHash } from 'node:crypto';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerReplayFreezeAlertKind } from '../tracker-hub-sync/trackerLandingQueue';
import { urgentQueueAlertKind } from './trackerHostWatchdogAlerts';
import { slotAlertKinds } from './trackerSlotInvariants';
import { launchWithoutRunKind } from './trackerWatchLaunchRequests';
import { trackerCosInboxKinds } from './trackerCosInbox';
import { isChiefReviewAlert, isCosQuestion, isOutageAlert } from './trackerCosAlertKinds';
import { chiefReviewEmergency } from './trackerCosDelivery';
import { landingBlockerKind, stallAlertKind } from './trackerStallEvents';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';

const batchSize = 8;
const immediateAlertKinds = new Set([
	landingBlockerKind,
	urgentQueueAlertKind,
	stallAlertKind,
	trackerReplayFreezeAlertKind
]);
/** Inbox alerts live for a week, so forgetting a receipt sooner would send its alert again. */
const rememberedReceipts = 5000;

/** Find one unsent alert per item and condition, across queue IDs and hosts. */
export function unsentCosAlerts(
	store: TrackerPersistenceService,
	alerts: readonly TrackerWatchdogAlert[]
) {
	const sent = sentIds(store);
	const seen = new Set(alerts.filter(({ id }) => sent.has(id)).map(conditionReceiptKey));
	return alerts.filter((alert) => {
		const key = conditionReceiptKey(alert);
		const legacy = messageReceiptKey(alert);
		if (seen.has(key) || store.getMeta(key) !== null || (legacy && store.getMeta(legacy) !== null))
			return false;
		seen.add(key);
		return true;
	});
}

export async function sendWatchdogAlerts(
	store: TrackerPersistenceService,
	driver: TrackerWatchdogPort,
	source: readonly TrackerWatchdogAlert[] | (() => readonly TrackerWatchdogAlert[]),
	signal: AbortSignal
): Promise<void> {
	const readAlerts = typeof source === 'function' ? source : () => source;
	const alerts = readAlerts();
	const unsent = unsentCosAlerts(store, alerts).sort(
		(a, b) => alertRank(a) - alertRank(b) || (a.queued_at ?? a.at) - (b.queued_at ?? b.at)
	);
	const batch = driver.selectBatch?.(unsent) ?? unsent.slice(0, driver.batchLimit ?? batchSize);
	if (!batch.length) return;
	const stillCurrent = () => {
		const key = (alert: TrackerWatchdogAlert) => `${alert.id}:${conditionReceiptKey(alert)}`;
		const current = new Set(unsentCosAlerts(store, readAlerts()).map(key));
		return batch.every((alert) => current.has(key(alert)));
	};
	if (!stillCurrent()) return;
	if (!(await driver.send(batch, signal, { backlog: unsent.length > batch.length, stillCurrent })))
		return;
	recordCosReceipts(store, batch, alerts);
}

export function recordCosReceipts(
	store: TrackerPersistenceService,
	alerts: readonly TrackerWatchdogAlert[],
	open: readonly TrackerWatchdogAlert[] = []
): void {
	if (!alerts.length) return;
	const sent = sentIds(store);
	// Receipts for open alerts move to the newest end, so the cap cannot drop one and resend it.
	for (const { id } of open) if (sent.delete(id)) sent.add(id);
	const receipts: Record<string, string> = {};
	for (const alert of alerts) {
		sent.add(alert.id);
		receipts[conditionReceiptKey(alert)] = '1';
		const key = messageReceiptKey(alert);
		if (key) receipts[key] = '1';
	}
	store.writeMeta({
		...receipts,
		watchdog_cos_sent: JSON.stringify([...sent].slice(-rememberedReceipts))
	});
}

export function conditionReceiptKey(alert: TrackerWatchdogAlert): string {
	const { item_id, kind, host, identity, reason } = alert;
	const manual = trackerCosInboxKinds.has(kind);
	const scope = !manual && slotAlertKinds.has(kind) ? `${host}\0` : '';
	const condition = manual ? reason.trim().replace(/\s+/g, ' ') : identity;
	const digest = createHash('sha256').update(`${kind}\0${scope}${condition}`).digest('hex');
	return `watchdog_cos_condition:${item_id}:${digest}`;
}

export function cosReceiptReference(alert: TrackerWatchdogAlert): string {
	return createHash('sha256')
		.update(messageReceiptKey(alert) ?? alert.id)
		.digest('hex')
		.slice(0, 24);
}

/** @pure True for a message whose receipt follows its text instead of its queue ID. */
export function cosMessageVersioned(alert: TrackerWatchdogAlert): boolean {
	return messageReceiptKey(alert) !== undefined;
}

/** Explicit CoS messages are versioned by their full text, independent of host and queue ID. */
function messageReceiptKey({
	item_id,
	kind,
	reason,
	identity
}: TrackerWatchdogAlert): string | undefined {
	if (
		!kind.startsWith('chief-') &&
		kind !== 'cos-message' &&
		(kind !== 'alert' || !/\bcredential\/access dependency\b/i.test(reason))
	)
		return undefined;
	const digest = createHash('sha256')
		.update(kind.startsWith('chief-') ? identity : reason)
		.digest('hex');
	return `watchdog_cos_message:${item_id}:${digest}`;
}

function sentIds(store: TrackerPersistenceService) {
	return new Set<string>(JSON.parse(store.getMeta('watchdog_cos_sent') ?? '[]'));
}

const runInterventionKinds = new Set(['run-stall', 'answer-delivery', 'pane-delivery']);
const isDeliveryEmergency = (kind: string, reason: string) =>
	chiefReviewEmergency(kind, reason) || runInterventionKinds.has(kind);

function alertRank(alert: TrackerWatchdogAlert) {
	const { kind, reason } = alert;
	if (immediateAlertKinds.has(kind)) return 0;
	// A held ask reaches Daniel only through Chief of Staff, so only outages queue ahead of it.
	if (kind === 'chief-review') return 2;
	if (isDeliveryEmergency(kind, reason)) return 1;
	if (isCosQuestion(alert) && trackerCosInboxKinds.has(kind)) return 3;
	if (trackerCosInboxKinds.has(kind)) return 4;
	if (isOutageAlert(kind)) return 1;
	// Held Tracker plumbing is for Chief of Staff alone: after messages, ahead of health checks.
	if (isChiefReviewAlert(kind)) return 5;
	return kind === launchWithoutRunKind ? 6 : 7;
}
