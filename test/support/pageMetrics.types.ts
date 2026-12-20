/** Raw readings from one page view. A missing reading is null, never zero. */
export interface PageSample {
	/** When the document loaded, and which view inside that document this is. */
	load: number;
	view: number;
	path: string;
	/** The page a single-page app shows, and the component a preview shows, as rendered. */
	page: string | null;
	unit: string | null;
	width: number;
	height: number;
	loadMs: number | null;
	renderMs: number | null;
	bundleBytes: number | null;
	ttfbMs: number | null;
	fcpMs: number | null;
	lcpMs: number | null;
	interactionMs: number | null;
	transferBytes: number | null;
	decodedBytes: number | null;
	requestCount: number | null;
	calls: { path: string; durationMs: number }[];
}

export interface PageMetricsRun {
	file: string;
	runId: string;
	commit: string;
	app: string;
}

/** One page inside a document. The first view starts with the document itself. */
export interface PageView {
	index: number;
	start: number;
	page: string | null;
	unit: string | null;
	shownAt: number | null;
	lcpMs: number | null;
	interactionMs: number | null;
}

/** A page while its measurements are being taken. */
export interface MeasuredPage extends Window {
	__harnessPageSample: (sample: unknown) => Promise<void>;
	__harnessSendSample?: () => Promise<void> | undefined;
	__harnessView?: PageView;
}

/** One folder of a project's routes: its literal children, and the one that takes any value. */
export interface RouteFolder {
	fixed: Map<string, RouteFolder>;
	dynamic?: RouteFolder;
}
