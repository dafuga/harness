// @harness-uid u_bl6xl2h4a3
import type { TrackerChiefChannel } from '../TrackerNotificationService.types';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';
import { cosReceiptReference } from './trackerHostCos';
import { cosMessage, selectCosBatch } from './trackerCosMessage';

/** Delivers one formatted watchdog alert batch through the serialized Chief of Staff channel. */
export async function deliverWatchdogViaChiefChannel(
	chief: TrackerChiefChannel,
	alerts: readonly TrackerWatchdogAlert[],
	stillCurrent?: () => boolean
): Promise<boolean> {
	if (!chief.sendAlert || !alerts.length || stillCurrent?.() === false) return false;
	const id = alerts.map(cosReceiptReference).join(',');
	const { result } = await chief.sendAlert({ id, text: cosMessage(alerts) });
	return result.status === 'sent';
}

/** Watchdog port for hosts without tmux that still route CoS alerts through chiefChannel. */
export function channelWatchdogPort(
	fallback: TrackerWatchdogPort,
	chiefChannel?: () => TrackerChiefChannel | undefined
): TrackerWatchdogPort {
	if (!chiefChannel) return fallback;
	return {
		...fallback,
		selectBatch: (alerts) => selectCosBatch(alerts),
		async send(alerts, _signal, queue) {
			const chief = chiefChannel();
			return chief?.sendAlert
				? deliverWatchdogViaChiefChannel(chief, alerts, queue?.stillCurrent)
				: false;
		}
	};
}
