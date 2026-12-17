import type { PushState, PushStateRow } from './timerInternals.types';

const minuteMs = 60_000;
export const pushRepeatMs = 15 * minuteMs;
export const pushSpacingMs = minuteMs;

export function planPush(
	keys: readonly string[],
	previous: PushState,
	now: number
): { state: PushState; due: boolean; nextAt: number | null } {
	const sent = previous.sent.filter((key) => keys.includes(key));
	const state: PushState = {
		...previous,
		sent,
		...(!keys.length ? { holdUntil: null, failures: 0 } : {})
	};
	if (!keys.length) return { state, due: false, nextAt: null };
	if (state.holdUntil !== null && state.holdUntil > now) {
		return { state, due: false, nextAt: state.holdUntil };
	}
	if (state.lastSentAt === null) return { state, due: true, nextAt: now };
	const waited = now - state.lastSentAt;
	const fresh = keys.some((key) => !sent.includes(key));
	const interval = fresh ? pushSpacingMs : pushRepeatMs;
	if (waited >= interval) return { state, due: true, nextAt: now };
	return { state, due: false, nextAt: state.lastSentAt + interval };
}

export function deliveredState(keys: readonly string[], now: number): PushState {
	return { sent: keys, lastSentAt: now, holdUntil: null, failures: 0, lastError: null };
}

export function failedState(state: PushState, error: string, now: number): PushState {
	const failures = state.failures + 1;
	const wait = Math.min(pushRepeatMs, minuteMs * 2 ** Math.min(failures - 1, 5));
	return { ...state, failures, holdUntil: now + wait, lastError: error };
}

export function nextDueTime(keys: readonly string[], state: PushState): number | null {
	if (!keys.length) return null;
	if (state.holdUntil !== null) return state.holdUntil;
	if (state.lastSentAt !== null) return state.lastSentAt + pushRepeatMs;
	return null;
}

export function readPushState(sql: SqlStorage): PushState {
	const row = sql
		.exec<PushStateRow>(
			"SELECT sent, last_sent_at, hold_until, failures, last_error FROM timer_push_state WHERE id = 'needs_you'"
		)
		.toArray()[0];
	if (!row) {
		return { sent: [], lastSentAt: null, holdUntil: null, failures: 0, lastError: null };
	}
	return {
		sent: JSON.parse(row.sent) as string[],
		lastSentAt: row.last_sent_at === null ? null : Number(row.last_sent_at),
		holdUntil: row.hold_until === null ? null : Number(row.hold_until),
		failures: Number(row.failures),
		lastError: row.last_error
	};
}

export function writePushState(sql: SqlStorage, state: PushState): void {
	sql.exec(
		`INSERT INTO timer_push_state(id, sent, last_sent_at, hold_until, failures, last_error)
		 VALUES ('needs_you', ?, ?, ?, ?, ?)
		 ON CONFLICT(id) DO UPDATE SET
		   sent = excluded.sent,
		   last_sent_at = excluded.last_sent_at,
		   hold_until = excluded.hold_until,
		   failures = excluded.failures,
		   last_error = excluded.last_error`,
		JSON.stringify(state.sent),
		state.lastSentAt,
		state.holdUntil,
		state.failures,
		state.lastError
	);
}
