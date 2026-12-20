export type PageSpeedDevice = 'desktop' | 'tablet' | 'mobile';
export type PageSpeedLegacyDevice = 'Mac' | 'Web' | 'iPhone';

export interface PageSpeedCallSample {
	kind: 'factory' | 'api';
	name: string;
	durationMs: number | null;
}

/** E2E history v1 JSONL row produced by TestFactory (70v4h3). */
export interface PageSpeedHistoryRow {
	version: 1;
	runId: string;
	commit: string;
	pageId: string;
	device: PageSpeedDevice;
	width: number;
	height: number;
	recordedAt: string;
	loadMs?: number | null;
	renderMs?: number | null;
	bundleBytes?: number | null;
	ttfbMs: number | null;
	fcpMs: number | null;
	lcpMs: number | null;
	interactionMs: number | null;
	calls: PageSpeedCallSample[];
	transferBytes: number | null;
	decodedBytes: number | null;
	requestCount: number | null;
}

/** Shared performance budgets aligned with BuildFactory (ceyfdk). */
export interface PagePerformanceBudgets {
	transferBytes?: number | null;
	decodedBytes?: number | null;
	bundleBytes?: number | null;
	requestCount?: number | null;
	loadMs?: number | null;
	renderMs?: number | null;
	lcpMs?: number | null;
	fcpMs?: number | null;
	ttfbMs?: number | null;
	interactionMs?: number | null;
	callMs?: number | null;
}

export interface PageDeviceMeasures {
	device: PageSpeedDevice;
	width: number | null;
	height: number | null;
	commit: string | null;
	recordedAt: string | null;
	samples: number;
	loadMs: number | null;
	renderMs: number | null;
	ttfbMs: number | null;
	fcpMs: number | null;
	lcpMs: number | null;
	interactionMs: number | null;
	transferBytes: number | null;
	decodedBytes: number | null;
	requestCount: number | null;
	calls: PageSpeedCallSample[];
}

export interface PageSpeedTrendPoint {
	commit: string;
	recordedAt: string;
	device: PageSpeedDevice;
	width: number | null;
	height: number | null;
	samples: number;
	loadMs: number | null;
	renderMs: number | null;
	ttfbMs: number | null;
	fcpMs: number | null;
	lcpMs: number | null;
	interactionMs: number | null;
	transferBytes: number | null;
	decodedBytes: number | null;
	requestCount: number | null;
	maxCallMs: number | null;
}

export type PageBudgetMetric =
	| 'sizeKB'
	| 'transferBytes'
	| 'decodedBytes'
	| 'bundleBytes'
	| 'requestCount'
	| 'loadMs'
	| 'renderMs'
	| 'lcpMs'
	| 'fcpMs'
	| 'ttfbMs'
	| 'interactionMs'
	| 'callMs';

export interface PageBudgetWarning {
	metric: PageBudgetMetric;
	device?: PageSpeedDevice | PageSpeedLegacyDevice | 'build';
	measured: number | null;
	limit: number;
	reason?: 'exceeded' | 'missing';
	unit: 'KB' | 'bytes' | 'ms' | 'requests';
	label: string;
	operation?: string;
}

export interface PageSpeedData {
	sizeKB?: number;
	budgetKB?: number;
	bundleBytes?: number;
	loadSeconds?: Partial<Record<PageSpeedLegacyDevice, number>>;
	changeSeconds?: number;
	budgets?: PagePerformanceBudgets;
	current?: PageDeviceMeasures[];
	history?: PageSpeedTrendPoint[];
	warnings?: PageBudgetWarning[];
}

export interface AggregatedPageSpeed {
	current: PageDeviceMeasures[];
	history: PageSpeedTrendPoint[];
}

export interface TrendBar {
	commit: string;
	shortCommit: string;
	heightPct: number;
	warn: boolean;
	title: string;
}

export interface DeviceTrendSeries {
	device: PageSpeedDevice;
	viewport: string;
	metricLabel: string;
	commitCount: number;
	bars: TrendBar[];
}

export interface FormattedWarning {
	key: string;
	text: string;
}
