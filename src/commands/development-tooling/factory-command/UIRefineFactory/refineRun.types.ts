import type { FactoryRunOptions, FactoryRunReceipt } from '../factoryRun.types';

export interface RefinePageRequest {
	page: string;
	parts: string[];
	/** The same parts, small to large, each wave refined before the next. Default: all at once. */
	waves?: string[][];
	item: string;
	worktree: string;
	/** Commit to measure first. */
	commit: string;
	baseBranch?: string;
	maxRounds?: number;
	maxUsd?: number;
	maxMinutes?: number;
}

export interface RefinePageResult {
	status: 'landed' | 'review' | 'stopped';
	/** Why the rounds ended, in the factory's own words. */
	reason: string;
	bestCommit: string | null;
	rounds: number;
	costUsd: number;
	elapsedMs: number;
	outcome?: unknown;
}

export interface RefineDeps {
	runFactory: (name: string, options: FactoryRunOptions) => Promise<FactoryRunReceipt>;
	now: () => number;
	restore: (root: string, request: Record<string, unknown>) => Promise<unknown>;
}
