// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { acknowledgeCosReceipt, trackerAlertDisposition } from './trackerCosAcknowledged';
import { trackerChiefReviewAlerts } from './trackerChiefReviewQueue';
import { watchCosDelivery } from './trackerCosDelivery';
import {
	cosReceiptReference,
	recordCosReceipts,
	sendWatchdogAlerts,
	unsentCosAlerts
} from './trackerHostCos';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';
import type { TrackerCosRoundPorts } from './trackerCosDelivery.types';

const interval = 60_000;
const discardKey = 'watchdog_cos_discards';

/** Once a minute: refresh the other computer's alerts, check for stuck delivery, then send. */
export function trackerCosRound(
	store: TrackerPersistenceService,
	driver: TrackerWatchdogPort,
	ports: TrackerCosRoundPorts
) {
	const { now, local } = ports;
	let lastRun = -Infinity;
	let peerAlerts: readonly TrackerWatchdogAlert[] = [];
	const raised = () => [...local(), ...peerAlerts, ...trackerChiefReviewAlerts(store)];
	const alerts = (record = false) => eligibleCosAlerts(store, raised(), now(), record);
	return {
		alerts: () => alerts(),
		acknowledge: (reference: string) => acknowledgeCosReceipt(store, reference, raised()),
		async run(signal: AbortSignal, urgent: boolean) {
			if (!urgent && now() - lastRun < interval) return;
			lastRun = now();
			peerAlerts = (await driver.peers?.(signal)) ?? [];
			const deliverable = alerts(true).filter(({ kind }) => kind !== 'missing');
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
			const open = () => alerts(true).filter(({ kind }) => kind !== 'missing');
			watchCosDelivery(store, unsentCosAlerts(store, open()), now());
			await sendWatchdogAlerts(store, driver, open, signal);
		}
	};
}

function eligibleCosAlerts(
	store: TrackerPersistenceService,
	alerts: readonly TrackerWatchdogAlert[],
	at: number,
	record: boolean
) {
	const disposition = trackerAlertDisposition(store, at);
	const discarded = new Map<string, string>(JSON.parse(store.getMeta(discardKey) ?? '[]'));
	const originalSize = discarded.size;
	const open = alerts.filter((alert) => {
		const receipt = `${cosReceiptReference(alert)}:${alert.at}`;
		if (discarded.has(receipt)) return false;
		const reason = disposition(alert);
		if (record && reason) discarded.set(receipt, reason);
		return !reason;
	});
	if (discarded.size === originalSize) return open;
	const entries = [...discarded];
	store.writeMeta({ [discardKey]: JSON.stringify(entries.slice(-5000)) });
	for (const [receipt, reason] of entries.slice(originalSize))
		process.stderr.write(
			`${JSON.stringify({ event: 'tracker-cos-alert-dropped', receipt, reason, at })}\n`
		);
	return open;
}
