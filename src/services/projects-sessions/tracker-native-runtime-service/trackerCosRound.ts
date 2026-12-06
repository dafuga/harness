// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { acknowledgeCosReceipt, trackerAlertAcknowledged } from './trackerCosAcknowledged';
import { urgentWorkstreamAlerts } from './trackerUrgentWorkstreamAlerts';
import { trackerChiefReviewAlerts } from './trackerChiefReviewQueue';
import { isTimeCriticalAlert } from './trackerCosAlertKinds';
import { watchCosDelivery } from './trackerCosDelivery';
import { freshCosInbox, recordFoldedReceipts } from './trackerCosFreshness';
import { recordCosReceipts, sendWatchdogAlerts, unsentCosAlerts } from './trackerHostCos';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';
import type { TrackerCosRoundPorts } from './trackerCosDelivery.types';

const interval = 60_000;

/** Once a minute: refresh the other computer's alerts, check for stuck delivery, then send. */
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
	const acknowledged = () => trackerAlertAcknowledged(store);
	const alerts = () => {
		const dealtWith = acknowledged();
		return raised().filter((alert) => !dealtWith(alert));
	};
	return {
		alerts,
		acknowledge: (reference: string) => acknowledgeCosReceipt(store, reference, raised()),
		async run(signal: AbortSignal, urgent: boolean) {
			if (!roundDue(store, ports, lastRun, urgent)) return;
			lastRun = ports.now();
			workstreams = urgentWorkstreamAlerts(store, lastRun);
			peerAlerts = (await driver.peers?.(signal)) ?? [];
			const present = alerts().filter(({ kind }) => kind !== 'missing');
			const inbox = freshCosInbox(store, present, ports.now());
			const deliverable = inbox.open;
			// Receipted, so an alert dealt with before it was sent stays quiet if its item reopens.
			recordCosReceipts(
				store,
				[...unsentCosAlerts(store, raised().filter(acknowledged())), ...inbox.retired],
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
			const acknowledgedNow = acknowledged();
			const open = deliverable.filter((alert) => !acknowledgedNow(alert));
			watchCosDelivery(store, unsentCosAlerts(store, open), ports.now());
			await sendWatchdogAlerts(store, driver, open, signal);
			recordFoldedReceipts(store, inbox);
		}
	};
}

function roundDue(
	store: TrackerPersistenceService,
	ports: TrackerCosRoundPorts,
	lastRun: number,
	urgent: boolean
): boolean {
	return (
		urgent ||
		ports.now() - lastRun >= interval ||
		unsentCosAlerts(store, ports.local()).some(isTimeCriticalAlert)
	);
}
