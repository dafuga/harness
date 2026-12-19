// @harness-uid u_vqnqshfas2
import type {
	TrackerChiefAlert,
	TrackerChiefChannel,
	TrackerChiefMessage,
	TrackerDestination,
	TrackerNotificationOptions,
	TrackerPayloadFields
} from '../TrackerNotificationService.types';
import { sendChiefChatTurn } from './chiefChatTurn';
import { webhookRequest } from './deliveryRequest';
import { isoTime } from './notificationRules';

/**
 * Chief of Staff's channel on the hub: delivers serialized turns to an active chat session
 * adapter when configured, or to the digest/Chief of Staff destination. Undefined when none is
 * configured and available here.
 */
export function trackerChiefChannel(
	options: TrackerNotificationOptions
): TrackerChiefChannel | undefined {
	const { role, webhook, chiefOfStaff, chiefSession, destinations, queue, source, now } = options;
	if (role !== 'hub') return undefined;
	const destination = [webhook?.destination, chiefOfStaff].find(
		(candidate) => candidate && destinations.available(candidate)
	);
	if (!chiefSession && !destination) return undefined;
	const deliver = (
		attempt: string,
		text: string,
		payload: TrackerPayloadFields & { event_id: string; event: string }
	) =>
		// One delivery at a time: Hub messages, digests and watchdog alerts never collide.
		queue.exclusive(async () => {
			const adapter = chiefSession?.();
			if (adapter || !destination)
				return { attempt, result: await sendChiefChatTurn(adapter, text) };
			return sendDestination(destinations, destination, payload);
		});
	return {
		send: (message: TrackerChiefMessage) => {
			const attempt = `hub_message|${message.id}`;
			return deliver(attempt, message.text, {
				event_id: attempt,
				event: 'hub_message',
				to: 'chief_of_staff',
				message_id: message.id,
				item_id: message.itemId,
				text: message.text,
				node: source.node,
				sent_at: isoTime(now())
			});
		},
		sendAlert: (alert: TrackerChiefAlert) => {
			const attempt = `watchdog_alert|${alert.id}`;
			return deliver(attempt, alert.text, {
				event_id: attempt,
				event: 'watchdog_alert',
				to: 'chief_of_staff',
				alert_id: alert.id,
				text: alert.text,
				node: source.node,
				sent_at: isoTime(now())
			});
		}
	};
}

async function sendDestination(
	destinations: TrackerNotificationOptions['destinations'],
	destination: TrackerDestination,
	payload: TrackerPayloadFields & { event_id: string; event: string }
) {
	const request = webhookRequest(destination, payload);
	return { attempt: request.id, result: await destinations.send(request) };
}
