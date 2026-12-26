// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { acknowledgeCosReceipt, trackerAlertAcknowledged } from './trackerCosAcknowledged';
import { urgentWorkstreamAlerts } from './trackerUrgentWorkstreamAlerts';
import { trackerChiefReviewAlerts } from './trackerChiefReviewQueue';
import { watchCosDelivery } from './trackerCosDelivery';
import { freshCosInbox, recordFoldedReceipts } from './trackerCosFreshness';
import { recordCosReceipts, sendWatchdogAlerts, unsentCosAlerts } from './trackerHostCos';
import { escalateMissedOverdueRechecks } from './trackerOverdueRecheckEscalation';
import { escalateMissedRecoveryRechecks } from './trackerRecoveryFallback';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';
import type { TrackerCosRoundPorts } from './trackerCosDelivery.types';
import { stallAlertKind, stallAlertWake } from './trackerStallEvents';

const interval = 60_000;

/** Send stall reports when journaled and refresh the full Chief of Staff queue once a minute. */
export function trackerCosRound(
	store: TrackerPersistenceService,
	driver: TrackerWatchdogPort,
	ports: TrackerCosRoundPorts
) {
	let lastRun = -Infinity;
	let peerAlerts: readonly TrackerWatchdogAlert[] = [];
	let workstreams: readonly TrackerWatchdogAlert[] = [];
	const raised = () => [
		...ports.local(),
		...peerAlerts,
		...trackerChiefReviewAlerts(store),
		...workstreams
	];
	const acknowledged = () => trackerAlertAcknowledged(store, ports.now());
	const alerts = () => {
		const dealtWith = acknowledged();
		return raised().filter((alert) => !dealtWith(alert));
	};
	let queued = Promise.resolve();
	const enqueue = (delivery: () => Promise<void>) => {
		const attempt = queued.then(delivery);
		queued = attempt.catch(() => {});
		return attempt;
	};
	const watchStalls = watchStallWake(store, (signal) =>
		enqueue(async () => {
			signal.throwIfAborted();
			const stalls = alerts().filter(({ kind }) => kind === stallAlertKind);
			const inbox = freshCosInbox(store, stalls, ports.now());
			await sendWatchdogAlerts(store, driver, inbox.open, signal);
			recordFoldedReceipts(store, inbox);
		})
	);
	return {
		alerts,
		acknowledge: (reference: string) => acknowledgeCosReceipt(store, reference, raised()),
		run(signal: AbortSignal, urgent: boolean) {
			watchStalls(signal);
			return enqueue(async () => {
				signal.throwIfAborted();
				if (!urgent && ports.now() - lastRun < interval) return;
				lastRun = ports.now();
				workstreams = urgentWorkstreamAlerts(store, lastRun);
				peerAlerts = (await driver.peers?.(signal)) ?? [];
				escalateMissedOverdueRechecks(store, raised(), ports.now());
				escalateMissedRecoveryRechecks(store, raised(), ports.now());
				await deliverCosQueue(store, driver, { now: ports.now(), raised: raised() }, signal);
			});
		}
	};
}

function watchStallWake(
	store: TrackerPersistenceService,
	send: (signal: AbortSignal) => Promise<void>
) {
	let watching = false;
	return (signal: AbortSignal) => {
		if (watching || signal.aborted) return;
		watching = true;
		let wake = store.getMeta(stallAlertWake);
		let pending = false;
		const flush = () => {
			const next = store.getMeta(stallAlertWake);
			if (pending || next === wake) return;
			wake = next;
			pending = true;
			void send(signal)
				.catch(() => {
					// The receipt remains pending for the normal delivery retry.
				})
				.finally(() => {
					pending = false;
					if (!signal.aborted) flush();
				});
		};
		const unsubscribe = store.subscribe(flush);
		signal.addEventListener(
			'abort',
			() => {
				unsubscribe();
				watching = false;
			},
			{ once: true }
		);
	};
}

async function deliverCosQueue(
	store: TrackerPersistenceService,
	driver: TrackerWatchdogPort,
	{ now, raised }: { now: number; raised: TrackerWatchdogAlert[] },
	signal: AbortSignal
) {
	const acknowledged = trackerAlertAcknowledged(store, now);
	const present = alertsForDelivery(raised.filter((alert) => !acknowledged(alert)));
	const inbox = freshCosInbox(store, present, now);
	const deliverable = inbox.open;
	// Receipted, so an alert dealt with before it was sent stays quiet if its item reopens.
	recordCosReceipts(
		store,
		[...unsentCosAlerts(store, raised.filter(acknowledged)), ...inbox.retired],
		deliverable
	);
	const pending = unsentCosAlerts(store, deliverable);
	const confirmed =
		pending.length && (await driver.receipts?.(pending, signal).catch(() => undefined));
	signal.throwIfAborted();
	if (confirmed)
		recordCosReceipts(
			store,
			pending.filter(({ id }) => confirmed.has(id)),
			deliverable
		);
	// Checked before sending, so a send that throws cannot hide the backlog.
	const acknowledgedNow = trackerAlertAcknowledged(store, now);
	const open = () => deliverable.filter((alert) => !acknowledgedNow(alert));
	watchCosDelivery(store, unsentCosAlerts(store, open()), now);
	await sendWatchdogAlerts(store, driver, open, signal);
	recordFoldedReceipts(store, inbox);
}

function alertsForDelivery(alerts: TrackerWatchdogAlert[]) {
	const covered = new Set(
		alerts
			.filter(({ kind }) => kind === stallAlertKind)
			.map(({ item_id, reason }) => `${item_id}:${reason.split(' · Retro ')[0]}`)
	);
	return alerts.filter(
		({ kind, item_id, reason }) =>
			kind !== 'missing' &&
			!(['idle', 'overdue'].includes(kind) && covered.has(`${item_id}:${reason}`))
	);
}
