export interface ClockLogEntry {
	kind: 'advance' | 'schedule' | 'fire' | 'cancel';
	atMs: number;
	detail?: string;
}

export interface FakeClock {
	now(): number;
	date(): Date;
	setTimeout(callback: () => unknown, delayMs: number): number;
	clearTimeout(id: number): void;
	advance(ms: number): number;
	advanceAsync(ms: number): Promise<number>;
	pending(): number;
	log(): readonly ClockLogEntry[];
}

interface ScheduledTimer {
	id: number;
	dueAt: number;
	callback: () => unknown;
}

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

export function createFakeClock(initialMs = 0): FakeClock {
	assertNonNegativeFinite(initialMs, 'initialMs');
	let currentMs = initialMs;
	let nextId = 1;
	const timers = new Map<number, ScheduledTimer>();
	const entries: ClockLogEntry[] = [];

	function setTimeout(callback: () => unknown, delayMs: number): number {
		assertNonNegativeFinite(delayMs, 'delayMs');
		const id = nextId++;
		const dueAt = currentMs + delayMs;
		timers.set(id, { id, dueAt, callback });
		entries.push({ kind: 'schedule', atMs: currentMs, detail: `timer#${id}@${dueAt}` });
		return id;
	}

	function clearTimeout(id: number): void {
		if (!timers.delete(id)) return;
		entries.push({ kind: 'cancel', atMs: currentMs, detail: `timer#${id}` });
	}

	function advance(ms: number): number {
		assertNonNegativeFinite(ms, 'advance ms');
		const targetMs = currentMs + ms;
		entries.push({ kind: 'advance', atMs: targetMs, detail: `+${ms}ms` });
		let fired = 0;
		for (
			let timer = nextDueTimer(timers, targetMs);
			timer;
			timer = nextDueTimer(timers, targetMs)
		) {
			timers.delete(timer.id);
			currentMs = timer.dueAt;
			entries.push({ kind: 'fire', atMs: currentMs, detail: `timer#${timer.id}` });
			timer.callback();
			fired++;
		}
		currentMs = targetMs;
		return fired;
	}

	async function advanceAsync(ms: number): Promise<number> {
		assertNonNegativeFinite(ms, 'advance ms');
		const targetMs = currentMs + ms;
		entries.push({ kind: 'advance', atMs: targetMs, detail: `+${ms}ms` });
		let fired = 0;
		for (
			let timer = nextDueTimer(timers, targetMs);
			timer;
			timer = nextDueTimer(timers, targetMs)
		) {
			timers.delete(timer.id);
			currentMs = timer.dueAt;
			entries.push({ kind: 'fire', atMs: currentMs, detail: `timer#${timer.id}` });
			await timer.callback();
			fired++;
		}
		currentMs = targetMs;
		return fired;
	}

	return {
		now: () => currentMs,
		date: () => new Date(currentMs),
		setTimeout,
		clearTimeout,
		advance,
		advanceAsync,
		pending: () => timers.size,
		log: () => entries.map((entry) => ({ ...entry }))
	};
}
