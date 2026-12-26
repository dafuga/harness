import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import type { TimerJobFence } from './timerFence.types';
import type { ReminderRow, RemindersJobDeps } from './timerInternals.types';
import type { ReminderSink, TimerItem, TimerJobOutcome } from './timers.types';
import { trackerIsoTime } from './timerTime';

const confirmDelivery = confirmReceipt({ outcomes: ['accepted'] });
const retryDelayMs = 60_000;

/** Run one durable reminders tick: cancellation, reschedule, parked hold, and fenced delivery. */
export async function runRemindersJob(deps: RemindersJobDeps): Promise<TimerJobOutcome> {
	const { sql, store, fence, sink, now } = deps;
	const generation = fence.workerGeneration('reminders', now);
	if (generation === undefined) {
		return { job: 'reminders', ran: false, effects: 0, nextAt: null };
	}
	reconcileReminders(sql, store.listItems());
	const active = readActiveReminders(sql);
	let effects = 0;
	let nextAt: number | null = null;
	for (const row of active) {
		const item = store.getItem(row.item_id);
		if (!item || !matchesReminder(item, row.reminder_key)) {
			closeReminder(sql, row.reminder_key);
			continue;
		}
		const parked = parkedUntil(item);
		const dueAt = Math.max(Number(row.next_at), parked);
		if (dueAt > now) {
			nextAt = minTime(nextAt, dueAt);
			continue;
		}
		const result = await deliverOneReminder({ sql, fence, sink, item, row, generation, now });
		effects += result.delivered ? 1 : 0;
		nextAt = minTime(nextAt, result.nextAt);
	}
	return { job: 'reminders', ran: true, effects, nextAt };
}

function reconcileReminders(sql: SqlStorage, items: readonly TimerItem[]): void {
	const currentKeys = new Map<string, { itemId: string; remindAt: number }>();
	for (const item of items) {
		const scheduled = scheduledReminder(item);
		if (scheduled) currentKeys.set(scheduled.key, { itemId: item.id, remindAt: scheduled.at });
	}
	for (const row of readActiveReminders(sql)) {
		if (!currentKeys.has(row.reminder_key)) closeReminder(sql, row.reminder_key);
	}
	for (const [key, entry] of currentKeys) {
		sql.exec(
			`INSERT OR IGNORE INTO timer_reminders(reminder_key, item_id, remind_at, status, pings, next_at)
			 VALUES (?, ?, ?, 'active', 0, ?)`,
			key,
			entry.itemId,
			entry.remindAt,
			entry.remindAt
		);
	}
}

async function deliverOneReminder(input: {
	sql: SqlStorage;
	fence: TimerJobFence;
	sink: ReminderSink;
	item: TimerItem;
	row: ReminderRow;
	generation: number;
	now: number;
}): Promise<{ delivered: boolean; nextAt: number | null }> {
	const { sql, fence, sink, item, row, generation, now } = input;
	const operation = `reminders|${row.reminder_key}|${row.pings}`;
	if (fence.hasRecordedEffect('reminders', operation)) {
		closeReminder(sql, row.reminder_key);
		return { delivered: false, nextAt: null };
	}
	const title = typeof item.state.title === 'string' ? item.state.title : item.id;
	const remindAt =
		typeof item.state.remind_at === 'string'
			? item.state.remind_at
			: trackerIsoTime(Number(row.remind_at));
	const reply = await sink.deliver({
		operation,
		itemId: item.id,
		title,
		remindAt,
		reminderNumber: Number(row.pings),
		sentAt: trackerIsoTime(now)
	});
	const confirmation = confirmDelivery(reply, {
		parse: (value) => (value && typeof value === 'object' && 'ok' in value ? value : undefined),
		match: (receipt) => (receipt.ok === true ? 'accepted' : undefined)
	});
	if (!confirmation.confirmed) {
		const retryAt = now + retryDelayMs;
		sql.exec(
			'UPDATE timer_reminders SET next_at = ? WHERE reminder_key = ?',
			retryAt,
			row.reminder_key
		);
		return { delivered: false, nextAt: retryAt };
	}
	const recorded = fence.recordWorkerEffect('reminders', generation, operation, 'sent');
	if (!recorded) return { delivered: false, nextAt: null };
	closeReminder(sql, row.reminder_key);
	return { delivered: true, nextAt: null };
}

function scheduledReminder(item: TimerItem): { key: string; at: number } | undefined {
	if (!activeScheduledItem(item)) return undefined;
	const raw = item.state.remind_at;
	if (typeof raw !== 'string' || !raw.trim()) return undefined;
	const at = Date.parse(raw);
	if (!Number.isFinite(at)) return undefined;
	const stamp = item.clocks.remind_at || raw;
	return { key: `remind_at|${item.id}|${stamp}`, at };
}

function activeScheduledItem(item: TimerItem): boolean {
	const status = String(item.state.status ?? 'open');
	if (status === 'done' || status === 'ignored') return false;
	return item.state.kind !== 'reminder' || status !== 'blocked';
}

function matchesReminder(item: TimerItem, key: string): boolean {
	return scheduledReminder(item)?.key === key;
}

function parkedUntil(item: TimerItem): number {
	const raw = item.state.parked_until ?? item.state.snoozed_until;
	if (typeof raw !== 'string') return 0;
	const parsed = Date.parse(raw);
	return Number.isFinite(parsed) ? parsed : 0;
}

function readActiveReminders(sql: SqlStorage): ReminderRow[] {
	return sql
		.exec<ReminderRow>(
			"SELECT reminder_key, item_id, remind_at, status, pings, next_at FROM timer_reminders WHERE status = 'active' ORDER BY next_at, reminder_key"
		)
		.toArray();
}

function closeReminder(sql: SqlStorage, key: string): void {
	sql.exec("UPDATE timer_reminders SET status = 'closed' WHERE reminder_key = ?", key);
}

function minTime(current: number | null, candidate: number | null): number | null {
	if (candidate === null) return current;
	if (current === null) return candidate;
	return Math.min(current, candidate);
}
