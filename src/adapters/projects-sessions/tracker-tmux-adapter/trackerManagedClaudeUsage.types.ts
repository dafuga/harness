// @harness-uid u_hhs647tr36
export interface TrackerUsageLine {
	/** When the provider wrote the line, or NaN when it did not say. */
	at: number;
	line: string;
}

export type TrackerUsageCache = Map<string, { stamp: string; lines: TrackerUsageLine[] }>;
