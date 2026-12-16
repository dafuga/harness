// @harness-uid u_bl6xl2h4a3
import {
	formatHubDeliveredNote,
	formatHubRefusedNote,
	hubPaneMessage
} from '../../../utils/projects-sessions/hubSessionMessages';
import type { HubThreadMessage } from '../../../utils/projects-sessions/hubSessionMessages.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import { pendingHubMessages, recordHubReceipt } from './trackerHubMessageNotes';
import type { Destination, HubMessageDelivery, LocalRun } from './trackerHubMessages.types';
import {
	isAddressedTrackerCli,
	recordedPaneKey,
	trackerPaneDeliveryAttempt
} from './trackerPaneDeliveryAttempt';

/**
 * Types each stored session message of the last day into its run's pane, from the computer that
 * runs it only. A run that has ended or belongs to another item is refused, so no message ever
 * reaches a different session. Chief of Staff messages go through its channel on the hub instead.
 */
export function trackerHubMessageDelivery(input: HubMessageDelivery) {
	const { store, driver } = input;
	const now = input.now ?? Date.now;
	return async (signal: AbortSignal) => {
		for (const { itemId, message } of pendingHubMessages(store, now())) {
			const session = deliverySession(store, itemId, message);
			if (!session) continue;
			if ('refused' in session) {
				recordHubReceipt(store, itemId, formatHubRefusedNote(message.id, session.refused));
				continue;
			}
			if (!driver.deliver) return;
			const result = await trackerPaneDeliveryAttempt(
				store,
				driver.deliver,
				{
					at: now(),
					identity: `hub:${message.id}`,
					session: session.name,
					message: hubPaneMessage(message.id, message.text),
					waitForIdle: session.expected.cli === 'codex',
					expected: session.expected
				},
				signal
			);
			if (result === 'delivered')
				recordHubReceipt(store, itemId, formatHubDeliveredNote(message.id, session.name));
			if (result === 'failed')
				failHubDelivery(store, { itemId, messageId: message.id, session: session.name, at: now() });
		}
	};
}

function failHubDelivery(
	store: TrackerPersistenceService,
	{
		itemId,
		messageId,
		session,
		at
	}: { itemId: string; messageId: string; session: string; at: number }
) {
	const reason = `Tracker could not confirm this Hub message for item ${itemId} after retrying. Chief of Staff, check the composer in ${session}.`;
	recordHubReceipt(store, itemId, formatHubRefusedNote(messageId, reason));
	const key = `${itemId}:pane-delivery:${session}`;
	const alerts = readWatchdogAlerts(store);
	const previous = alerts[key] ?? alerts[`${itemId}:pane-delivery`];
	if (previous?.session === session && at - previous.at < 60 * 60_000) return;
	recordWatchdogAlert(
		store,
		{ itemId, kind: 'pane-delivery', key, session, identity: messageId, reason },
		at
	);
}

function deliverySession(
	store: TrackerPersistenceService,
	itemId: string,
	{ target }: HubThreadMessage
): Destination | { refused: string } | null {
	if (target.kind === 'cos' || target.node !== store.node) return null;
	const run = store.database
		.prepare('SELECT item_id, state, ended_at, tmux, cli, started_at FROM runs WHERE id = ?')
		.get(target.runId) as LocalRun | undefined;
	const label = `run ${target.runId} on ${target.node}`;
	if (run?.item_id !== itemId)
		return { refused: `${label} is not this item's session; it was not sent anywhere else` };
	if (run.ended_at !== null || run.state !== 'running')
		return { refused: `${label} has ended; it was not sent to any other session` };
	const { tmux, started_at: startedAt, cli } = run;
	if (!tmux || startedAt == null || !isAddressedTrackerCli(cli))
		return { refused: `${label} has no supported terminal composer` };
	return { name: tmux, expected: { startedAt, cli, key: recordedPaneKey(store, target.runId) } };
}
