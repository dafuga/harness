import type { ClockLogEntry, ClockState, FakeClock, ScheduledTimer } from './fakeClock.types';

export type { ClockLogEntry, FakeClock };

function assertNonNegativeFinite(value: number, label: string): void {
	if (!Number.isFinite(value) || value < 0) {
		throw new RangeError(`${label} must be a non-negative finite number.`);
	}
}

function nextDueTimer(
	timers: Map<number, ScheduledTimer>,
	targetMs: number
): ScheduledTimer | undefined {
	let chosen: ScheduledTimer | undefined;
	for (const timer of timers.values()) {
		if (timer.dueAt > targetMs) continue;
		if (
			!chosen ||
			timer.dueAt < chosen.dueAt ||
			(timer.dueAt === chosen.dueAt && timer.id < chosen.id)
		) {
			chosen = timer;
		}
	}
	return chosen;
}

function takeDueTimer(
	timers: Map<number, ScheduledTimer>,
	targetMs: number,
	entries: ClockLogEntry[]
): ScheduledTimer | undefined {
	const timer = nextDueTimer(timers, targetMs);
	if (!timer) return undefined;
	timers.delete(timer.id);
	entries.push({ kind: 'fire', atMs: timer.dueAt, detail: `timer#${timer.id}` });
	return timer;
}

function beginAdvance(state: ClockState, ms: number): number {
	assertNonNegativeFinite(ms, 'advance ms');
	const targetMs = state.currentMs + ms;
	state.entries.push({ kind: 'advance', atMs: targetMs, detail: `+${ms}ms` });
	return targetMs;
}

function scheduleTimer(state: ClockState, callback: () => unknown, delayMs: number): number {
	assertNonNegativeFinite(delayMs, 'delayMs');
	const id = state.nextId++;
	const dueAt = state.currentMs + delayMs;
	state.timers.set(id, { id, dueAt, callback });
	state.entries.push({ kind: 'schedule', atMs: state.currentMs, detail: `timer#${id}@${dueAt}` });
	return id;
}

function cancelTimer(state: ClockState, id: number): void {
	if (!state.timers.delete(id)) return;
	state.entries.push({ kind: 'cancel', atMs: state.currentMs, detail: `timer#${id}` });
}

function runSyncAdvance(state: ClockState, ms: number): number {
	const targetMs = beginAdvance(state, ms);
	let fired = 0;
	for (
		let timer = takeDueTimer(state.timers, targetMs, state.entries);
		timer;
		timer = takeDueTimer(state.timers, targetMs, state.entries)
	) {
		state.currentMs = timer.dueAt;
		timer.callback();
		fired++;
	}
	state.currentMs = targetMs;
	return fired;
}

async function runAsyncAdvance(state: ClockState, ms: number): Promise<number> {
	const targetMs = beginAdvance(state, ms);
	let fired = 0;
	for (
		let timer = takeDueTimer(state.timers, targetMs, state.entries);
		timer;
		timer = takeDueTimer(state.timers, targetMs, state.entries)
	) {
		state.currentMs = timer.dueAt;
		await timer.callback();
		fired++;
	}
	state.currentMs = targetMs;
	return fired;
}

export function createFakeClock(initialMs = 0): FakeClock {
	assertNonNegativeFinite(initialMs, 'initialMs');
	const state: ClockState = {
		currentMs: initialMs,
		nextId: 1,
		timers: new Map<number, ScheduledTimer>(),
		entries: []
	};
	return {
		now: () => state.currentMs,
		date: () => new Date(state.currentMs),
		setTimeout: (callback, delayMs) => scheduleTimer(state, callback, delayMs),
		clearTimeout: (id) => cancelTimer(state, id),
		advance: (ms) => runSyncAdvance(state, ms),
		advanceAsync: (ms) => runAsyncAdvance(state, ms),
		pending: () => state.timers.size,
		log: () => state.entries.map((entry) => ({ ...entry }))
	};
}
