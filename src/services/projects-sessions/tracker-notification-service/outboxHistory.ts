// @harness-uid u_vqnqshfas2
import type { OutboxRow } from './notificationState.types';
import type { OutboxState } from './outboxHistory.types';

/** Rows still to send or retry; every other status is settled history. */
const open = new Set<OutboxRow['status']>(['pending', 'failed']);

/** A row by key: the loaded row when there is one, otherwise settled history. */
export function outboxRow(state: OutboxState, key: string): OutboxRow | undefined {
	return state.outbox.get(key) ?? state.settledOutbox?.get(key);
}

/** Whether an event with this key was ever queued, settled or not. */
export function hasOutboxRow(state: OutboxState, key: string): boolean {
	return state.outbox.has(key) || state.settledOutbox?.get(key) !== undefined;
}

/** Sent rows of these kinds, for one item or all, created at or after `since`. */
export function sentOutboxRows(
	state: OutboxState,
	itemId: string | undefined,
	kinds: readonly string[],
	since = 0
): OutboxRow[] {
	const loaded = [...state.outbox.values()].filter(
		(row) =>
			row.status === 'sent' &&
			(itemId === undefined || row.itemId === itemId) &&
			kinds.includes(row.kind) &&
			row.createdAt >= since
	);
	const history = state.settledOutbox?.sentRows(itemId, kinds, since) ?? [];
	return [...loaded, ...history.filter(({ key }) => !state.outbox.has(key))];
}

/** Rows per status and the latest send. A loaded settled row is already in the history counts. */
export function outboxCounts(state: OutboxState) {
	const history = state.settledOutbox?.summary();
	const counts: Record<string, number> = { ...history?.counts };
	let lastSent = history?.lastSent ?? 0;
	for (const row of state.outbox.values()) {
		lastSent = Math.max(lastSent, row.sentAt ?? 0);
		if (history && !open.has(row.status)) continue;
		counts[row.status] = (counts[row.status] ?? 0) + 1;
	}
	return { counts, lastSent };
}
