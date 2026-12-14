// @harness-uid u_qjta3ajyem
import type { TrackerModelItem } from '../../src/utils/agents-providers/classifyTrackerTask.types';

export type TrialName = 'eye-checks' | 'model-pick' | 'flag-triage';

export interface ScoredOutcome {
	correct: boolean;
	confidence: number;
}

export interface LatencyStats {
	p50Ms: number;
	p95Ms: number;
	meanMs: number;
}

export interface CalibrationBucket {
	bucket: string;
	count: number;
	meanConfidence: number;
	accuracy: number;
}

export interface TrialDisagreement {
	id: string;
	expected: string;
	baseline: string;
	decisions: string;
	confidence: number;
	summary: string;
}

export interface BinaryMetrics {
	accuracy: number;
	precision: number;
	recall: number;
	falsePositiveRate: number;
	falseNegativeRate: number;
}

export interface TrialSideBySideReport {
	trial: TrialName;
	issue: string;
	mock: boolean;
	totalCases: number;
	baselineAccuracy: number;
	decisionsAccuracy: number;
	agreementRate: number;
	baselineLatency: LatencyStats;
	decisionsLatency: LatencyStats;
	baselineCostPer100Usd: number;
	decisionsCostPer100Usd: number;
	decisionsTotalSpendUsd: number;
	decisionsTotalInputTokens: number;
	extraMetrics: Record<string, number>;
	calibration: CalibrationBucket[];
	disagreements: TrialDisagreement[];
}

export interface TrialRunOptions {
	live?: boolean;
	maxRunUsd?: number;
	quotaLogPath?: string;
	apiKey?: string;
	environment?: string;
	logger?: Pick<Console, 'info' | 'warn'>;
}

export interface ParsedTrialArgs {
	trial: TrialName | 'all';
	live: boolean;
	json: boolean;
	maxRunUsd?: number;
}

export interface EyeCheckCase {
	id: string;
	kind: 'part-vs-design' | 'sheet-vs-feedback';
	summary: string;
	promptContext: string;
	imageBase64: string;
	groundTruthPass: boolean;
	baselineHaikuPass: boolean;
	baselineLatencyMs: number;
	baselineCostUsd: number;
}

export interface EyeRowResult {
	item: EyeCheckCase;
	predictedPass: boolean;
	confidence: number;
	latencyMs: number;
	spendUsd: number;
	inputTokens: number;
}

export type ModelTier = 'small' | 'standard' | 'strong';

export interface ModelPickCase {
	id: string;
	summary: string;
	item: TrackerModelItem;
	expectedTier: ModelTier;
}

export interface ModelPickRow {
	item: ModelPickCase;
	baselineTier: ModelTier;
	decisionsTier: ModelTier;
	baselineLatencyMs: number;
	decisionsLatencyMs: number;
	confidence: number;
	spendUsd: number;
	inputTokens: number;
}

export type FlagRoute = 'daniel' | 'cos';

export interface FlagTriageCase {
	id: string;
	summary: string;
	question: string;
	confirmKind?: 'deploy' | 'money' | 'secret';
	groundTruth: FlagRoute;
	baselineRoute: FlagRoute;
	baselineLatencyMs: number;
}

export interface FlagTriageRow {
	item: FlagTriageCase;
	decisionsRoute: FlagRoute;
	confidence: number;
	latencyMs: number;
	spendUsd: number;
	inputTokens: number;
}
