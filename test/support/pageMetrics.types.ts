/** Raw readings from one page load. A missing reading is null, never zero. */
export interface PageSample {
	load: number;
	path: string;
	width: number;
	height: number;
	ttfbMs: number | null;
	fcpMs: number | null;
	lcpMs: number | null;
	interactionMs: number | null;
	transferBytes: number | null;
	decodedBytes: number | null;
	requestCount: number;
	calls: { path: string; durationMs: number }[];
}

export interface PageMetricsRun {
	file: string;
	runId: string;
	commit: string;
	app: string;
}

/** A page while its measurements are being taken. */
export interface MeasuredPage extends Window {
	__harnessPageSample: (sample: unknown) => Promise<void>;
	__harnessSendSample?: () => Promise<void> | undefined;
	__harnessReadings?: { lcpMs: number | null; interactionMs: number | null };
}
