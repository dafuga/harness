export interface Stop {
	pid: number;
	pids: number[];
	item: string;
	reason: string;
}

export interface SweepMemory {
	unmanagedSince: Map<number, number>;
}

export interface LowMemory {
	since: number | null;
	alertedAt: number | null;
}
