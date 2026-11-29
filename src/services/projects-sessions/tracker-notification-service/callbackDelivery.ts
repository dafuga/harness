// @harness-uid u_vqnqshfas2
import type {
	TrackerNotificationItem,
	TrackerNotificationOptions,
	TrackerNotificationSource
} from '../TrackerNotificationService.types';
import type {
	CallbackEvent,
	CallbackRow,
	DeliveryAttempt,
	TrackerNotificationState
} from './notificationState.types';
import { callbackRequest } from './deliveryRequest';
import { clockTime, isoTime, minute, readyRows } from './notificationRules';

function completionEvents(item: TrackerNotificationItem): Map<string, CallbackEvent[]> {
	const events = new Map<string, CallbackEvent[]>();
	const { status, resolved } = item.clocks;
	if (item.status === 'done' && status) events.set(status, ['done']);
	if (item.resolved && resolved)
		events.set(resolved, [...(events.get(resolved) ?? []), 'resolved']);
	return events;
}

function callbackTargets(item: TrackerNotificationItem, source: TrackerNotificationSource) {
	const targets = [];
	const callback = item.callback;
	if (callback?.node === source.node) {
		const target =
			callback.kind === 'unlisted-url'
				? { destination: undefined, legacyTarget: undefined }
				: {
						destination: { id: callback.id, kind: callback.kind },
						legacyTarget: callback.legacyTarget
					};
		targets.push({ targetId: 'item', since: 0, ...target });
	}
	const agent = item.agent ? source.agent(item.agent) : undefined;
	if (agent)
		targets.push({
			targetId: `agent:${agent.name}`,
			destination: agent.target,
			since: agent.createdAt,
			legacyTarget: agent.legacyTarget
		});
	return targets;
}

function queueItemCallbacks(
	state: TrackerNotificationState,
	item: TrackerNotificationItem,
	options: TrackerNotificationOptions,
	now: number
): void {
	const { source } = options;
	const eventsByClock = completionEvents(item);
	if (!eventsByClock.size) return;
	const targets = callbackTargets(item, source);
	for (const [clock, events] of eventsByClock) {
		const at = clockTime(clock);
		if (at < source.createdAt - minute) continue;
		for (const { targetId, destination, since, legacyTarget } of targets) {
			const key = `${item.id}|${clock}|${targetId}`;
			if (at < since - minute || state.callbacks.has(key)) continue;
			const row: CallbackRow = {
				key,
				itemId: item.id,
				targetId,
				destination,
				legacyTarget,
				events,
				status: 'pending',
				attempts: 0,
				nextAt: now,
				createdAt: now
			};
			if (!destination) skipUnlistedCallback(row);
			state.callbacks.set(key, row);
		}
	}
}

function skipUnlistedCallback(row: CallbackRow) {
	row.status = 'failed';
	row.lastError = `Item callback skipped for ${row.events.join(' and ')}: URL is not on this node’s callback allowlist.`;
	row.legacyTarget = '{}';
}

function pendingItemUrl(row: CallbackRow): boolean {
	if (row.targetId !== 'item' || row.status !== 'pending') return false;
	const target = JSON.parse(row.legacyTarget ?? '{}');
	return typeof target?.url === 'string' && target.cmd === undefined;
}

/** Recheck pending URL bindings after a node restarts with a different allowlist. */
export function recoverCallbackSkips(state: TrackerNotificationState) {
	for (const row of state.callbacks.values()) {
		if (!pendingItemUrl(row)) continue;
		const issued = state.inFlight;
		const replaying = issued?.kind === 'callback' && issued.keys[0] === row.key;
		if (row.destination) {
			if (replaying) issued.request.destination = row.destination;
		} else {
			skipUnlistedCallback(row);
			if (replaying) delete state.inFlight;
		}
	}
	return unreportedCallbackSkips(state);
}

function unreportedCallbackSkips(state: TrackerNotificationState) {
	return [...state.callbacks.values()].filter(
		(row) => row.status === 'failed' && row.legacyTarget === '{}' && row.doneAt === undefined
	);
}

/** The note and inbox use the journal's own transaction. Keep the queue receipt until both commit. */
export function reportCallbackSkips(
	options: TrackerNotificationOptions,
	rows: readonly CallbackRow[],
	now: number
) {
	for (const { itemId, key, lastError: reason } of rows) {
		if (!reason) continue;
		options.onCallbackSkipped?.({ itemId, key, reason }, now);
		options.queue.update(({ callbacks }) => {
			const row = callbacks.get(key);
			if (row) row.doneAt = now;
		});
	}
}

export function scanCallbacks(
	state: TrackerNotificationState,
	options: TrackerNotificationOptions,
	now: number,
	itemIds?: readonly string[]
) {
	const { source } = options;
	const rows = itemIds ? itemIds.map((id) => source.item(id)) : source.items();
	for (const item of rows) {
		if (item?.title && !item.deleted && item.status !== 'ignored') {
			queueItemCallbacks(state, item, options, now);
		}
	}
	return unreportedCallbackSkips(state);
}

export function nextCallback(
	state: TrackerNotificationState,
	source: TrackerNotificationSource,
	now: number
): DeliveryAttempt | undefined {
	const row = readyRows(
		state.callbacks.values(),
		now,
		(entry) => entry.status === 'pending' && Boolean(entry.destination)
	)[0];
	if (!row?.destination) return undefined;
	const payload = {
		type: 'item',
		events: row.events,
		item: source.publicItem(row.itemId),
		node: source.node,
		sent_at: isoTime(now)
	};
	const request = callbackRequest(row.key, row.destination, payload, {
		id: row.itemId,
		events: row.events
	});
	return { kind: 'callback', keys: [row.key], request, startedAt: now };
}
