// @harness-uid u_bl6xl2h4a3
import { reviewActive } from './trackerOverdueRecheckEscalation';
import {
	formatHubDeliveredNote,
	formatHubRefusedNote,
	hubMessageLine,
	hubPaneMessage
} from '../../../utils/projects-sessions/hubSessionMessages';
import type { HubThreadMessage } from '../../../utils/projects-sessions/hubSessionMessages.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import { pendingHubMessages, recordHubReceipt } from './trackerHubMessageNotes';
import type {
	Destination,
	EndedRun,
	HubMessageDelivery,
	LocalRun
} from './trackerHubMessages.types';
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
			const shouldStop = await deliverOneHubMessage(
				store,
				driver,
				{ itemId, message, now },
				signal
			);
			if (shouldStop) return;
		}
	};
}

async function deliverOneHubMessage(
	store: TrackerPersistenceService,
	driver: HubMessageDelivery['driver'],
	{ itemId, message, now }: { itemId: string; message: HubThreadMessage; now: () => number },
	signal: AbortSignal
): Promise<boolean> {
	const session = deliverySession(store, itemId, message);
	if (!session) return false;
	if ('refused' in session) {
		recordHubReceipt(store, itemId, formatHubRefusedNote(message.id, session.refused));
		if (session.endedRun)
			surfaceUndeliveredHubMessage(store, {
				itemId,
				message,
				endedRun: session.endedRun,
				at: now()
			});
		return false;
	}
	const prompt = deliveryPrompt(store, itemId, message, now());
	if (!prompt) return false;
	if (!driver.deliver) return true;
	const result = await trackerPaneDeliveryAttempt(
		store,
		driver.deliver,
		{
			at: now(),
			identity: `hub:${message.id}`,
			session: session.name,
			message: prompt,
			waitForIdle: session.expected.cli === 'codex',
			expected: session.expected
		},
		signal
	);
	const ended =
		result === 'delivered' ? endedTargetAfterDelivery(store, message.target, session.name) : null;
	if (ended) {
		// The run ended between send and confirmation: never receipt a terminal run as
		// delivered. The refused receipt plus the brief preserve the handoff instead.
		const reason = `run ${ended.runId} on ${ended.node} has ended; it was not sent to any other session`;
		recordHubReceipt(store, itemId, formatHubRefusedNote(message.id, reason));
		surfaceUndeliveredHubMessage(store, {
			itemId,
			message,
			endedRun: ended,
			at: now()
		});
		return false;
	}
	if (result === 'delivered')
		recordHubReceipt(store, itemId, formatHubDeliveredNote(message.id, session.name));
	if (result === 'failed')
		failHubDelivery(store, { itemId, messageId: message.id, session: session.name, at: now() });
	return false;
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
	const reason = `Unconfirmed Hub message delivery (${messageId}) on ${store.node} in ${session}; run is not confirmed stopped. Check the composer or run tracker stop ${itemId.slice(0, 6)}.`;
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

/** Content-free Chief of Staff alert for a run-scoped handoff its run ended before delivery. */
function surfaceUndeliveredHubMessage(
	store: TrackerPersistenceService,
	{
		itemId,
		message,
		endedRun,
		at
	}: { itemId: string; message: HubThreadMessage; endedRun: EndedRun; at: number }
) {
	const reason = `Hub message ${message.id} for item ${itemId} was addressed to run ${endedRun.runId} on ${endedRun.node}, which ended before delivery, so it was not sent to any other session. It is preserved on the item for its successor; Chief of Staff, check the recovery checkpoint.`;
	recordWatchdogAlert(
		store,
		{
			itemId,
			kind: 'pane-delivery',
			key: `${itemId}:pane-delivery:${message.id}`,
			session: endedRun.tmux,
			identity: message.id,
			reason
		},
		at
	);
}

/** Re-read the target run after a send: a terminal run must never be receipted delivered. */
function endedTargetAfterDelivery(
	store: TrackerPersistenceService,
	target: HubThreadMessage['target'],
	tmux: string
): EndedRun | undefined {
	if (target.kind !== 'run') return undefined;
	const run = store.database
		.prepare('SELECT state, ended_at FROM runs WHERE id = ?')
		.get(target.runId) as { state: string; ended_at: number | null } | undefined;
	if (run?.ended_at === null && run?.state === 'running') return undefined;
	return { runId: target.runId, node: target.node, tmux };
}

function deliverySession(
	store: TrackerPersistenceService,
	itemId: string,
	{ target }: HubThreadMessage
): Destination | { refused: string; endedRun?: EndedRun } | null {
	if (target.kind !== 'run' || target.node !== store.node) return null;
	const run = store.database
		.prepare('SELECT item_id, state, ended_at, tmux, cli, started_at FROM runs WHERE id = ?')
		.get(target.runId) as LocalRun | undefined;
	const label = `run ${target.runId} on ${target.node}`;
	if (run?.item_id !== itemId)
		return { refused: `${label} is not this item's session; it was not sent anywhere else` };
	if (run.ended_at !== null || run.state !== 'running')
		return {
			refused: `${label} has ended; it was not sent to any other session`,
			endedRun: { runId: target.runId, node: target.node, tmux: run.tmux }
		};
	const { tmux, started_at: startedAt, cli } = run;
	if (!tmux || startedAt == null || !isAddressedTrackerCli(cli))
		return { refused: `${label} has no supported terminal composer` };
	return { name: tmux, expected: { startedAt, cli, key: recordedPaneKey(store, target.runId) } };
}

function deliveryPrompt(
	store: TrackerPersistenceService,
	itemId: string,
	message: HubThreadMessage,
	now: number
) {
	if (!message.text.startsWith(`Tracker overdue review ${message.id}. `))
		return hubPaneMessage(message.id, message.text);
	const row = store.database.prepare('SELECT * FROM items WHERE id = ?').get(itemId);
	if (reviewActive(row, now))
		return hubMessageLine(`${message.text} Reply with tracker reply ${message.id} "<progress>"`);
	recordHubReceipt(store, itemId, formatHubRefusedNote(message.id, 'Review closed or on hold'));
	return undefined;
}
