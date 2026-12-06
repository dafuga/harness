import type { QuotaWeightFit, ScorecardTaskKind } from './modelRunSignals.types';

export type ScorecardConfidence = 'low' | 'medium' | 'high';

export interface ModelScorecardRow {
	arm: string;
	model: string;
	effort: string | null;
	label: string;
	taskKind: ScorecardTaskKind | 'all';
	runs: number;
	tasks: number;
	doneTasks: number;
	donePct: number | null;
	firstTryPct: number | null;
	medianTimeToDoneMs: number | null;
	medianActiveMs: number | null;
	medianWaitingMs: number | null;
	medianTokensPerDoneTask: number | null;
	estWeeklyPctPerDoneTask: number | null;
	medianCostUsdPerDoneTask: number | null;
	confidence: ScorecardConfidence;
}

export interface ModelScorecard {
	generatedAt: string;
	mock: boolean;
	groupedByKind: boolean;
	rows: ModelScorecardRow[];
	quotaFit: QuotaWeightFit;
	dataSources: string[];
	limitations: string[];
}

export interface BuildScorecardOptions {
	byKind?: boolean;
	now?: number;
	mock?: boolean;
	dataSources?: readonly string[];
}
