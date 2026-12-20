import type { PagePerformanceBudgets } from '$reports/lib/projects-sessions/hub-home/pageSpeedProjection.types';

export interface ReadPageSpeedOptions {
	/** Directory containing JSONL E2E history files (`*.jsonl`). */
	historyDir: string;
	/** Optional BuildFactory budgets JSON file (`Record<pageId, PagePerformanceBudgets>`). */
	budgetsFile?: string;
	/** Restrict returned measurements to one stable pageId. */
	pageId?: string;
	/** Maximum bytes allowed per file before reading (default 1 MiB). */
	maxFileBytes?: number;
	/** Maximum cumulative bytes across all history files (default 4 MiB). */
	maxTotalBytes?: number;
}
