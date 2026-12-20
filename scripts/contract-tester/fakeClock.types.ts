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

export interface ScheduledTimer {
	id: number;
	dueAt: number;
	callback: () => unknown;
}

export interface ClockState {
	currentMs: number;
	nextId: number;
	timers: Map<number, ScheduledTimer>;
	entries: ClockLogEntry[];
}
