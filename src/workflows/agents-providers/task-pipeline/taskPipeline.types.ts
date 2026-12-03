// @harness-uid u_2kuhkmygej
export type PipelineModuleStatus =
	| 'pending'
	| 'running'
	| 'verifying'
	| 'landed'
	| 'failed'
	| 'held';

export type PipelineRunStatus = 'running' | 'succeeded' | 'failed' | 'held';

export interface PipelineModuleContract {
	readonly id: string;
	readonly moduleNumber: number;
	readonly wave: string;
	readonly unit: string;
	readonly title: string;
	readonly dependsOn: readonly string[];
	readonly ownerFiles: readonly string[];
	readonly testFiles: readonly string[];
	readonly verificationCommand?: string;
	readonly wantedContract: Record<string, unknown>;
}

export interface PipelinePlan {
	readonly feature: string;
	readonly trackerItem: string;
	readonly goal?: string;
	readonly designCommit?: string;
	readonly modules: readonly PipelineModuleContract[];
	readonly topologicalOrder: readonly string[];
}

export interface PipelineRung {
	readonly provider: 'claude' | 'codex' | 'gemini';
	readonly model: string;
	readonly intelligence: 'low' | 'medium' | 'high';
}

export interface PipelineQuotaReading {
	readonly provider: 'claude' | 'codex' | 'gemini';
	readonly weeklyUsedPercent: number | null;
	readonly source: string;
	readonly resetsAt?: string;
	readonly held?: boolean;
	readonly reason?: string;
}

export interface PipelinePlacementDecision {
	readonly host: string | null;
	readonly fits: boolean;
	readonly reason: string;
	readonly rankedHosts: readonly string[];
}

export interface ModuleExecutionInput {
	readonly runId: string;
	readonly feature: string;
	readonly trackerItem: string;
	readonly baseBranch: string;
	readonly module: PipelineModuleContract;
	readonly attemptNumber: number;
	readonly rung: PipelineRung;
	readonly host: string;
	readonly previousFailure?: string;
	readonly triageHint?: string;
}

export interface ModuleExecutionResult {
	readonly ok: boolean;
	readonly commit?: string;
	readonly worktree?: string;
	readonly summary: string;
	readonly error?: string;
	readonly inputTokens?: number;
	readonly outputTokens?: number;
	readonly durationMs?: number;
}

export interface ModuleVerificationResult {
	readonly passed: boolean;
	readonly command: string;
	readonly outputTail: string;
}

export interface TriageDecision {
	readonly action: 'escalate' | 'retry-with-hint' | 'contract-gap';
	readonly hint: string;
	readonly model: string;
	readonly inputTokens?: number;
	readonly outputTokens?: number;
}

export interface IntegrationReviewResult {
	readonly approved: boolean;
	readonly summary: string;
	readonly model: string;
	readonly inputTokens?: number;
	readonly outputTokens?: number;
}

export interface PipelineAdapters {
	readonly isMock: boolean;
	checkQuota(provider: PipelineRung['provider']): Promise<PipelineQuotaReading>;
	placeHost(
		kind: 'claude' | 'codex',
		excludeHosts: readonly string[]
	): Promise<PipelinePlacementDecision>;
	runModule(input: ModuleExecutionInput, signal: AbortSignal): Promise<ModuleExecutionResult>;
	verifyModule(
		module: PipelineModuleContract,
		execution: ModuleExecutionResult,
		signal: AbortSignal
	): Promise<ModuleVerificationResult>;
	landModule(
		module: PipelineModuleContract,
		execution: ModuleExecutionResult,
		targetBranch: string
	): Promise<{ landedCommit: string }>;
	triageModule(
		module: PipelineModuleContract,
		failures: readonly string[],
		signal: AbortSignal
	): Promise<TriageDecision>;
	reviewIntegration(
		plan: PipelinePlan,
		landedCommits: readonly { moduleId: string; commit: string }[],
		signal: AbortSignal
	): Promise<IntegrationReviewResult>;
	recordTrackerProgress(trackerItem: string, message: string): Promise<void>;
}

export interface PipelineRunRecord {
	readonly id: string;
	readonly feature: string;
	readonly trackerItem: string;
	readonly planPath: string;
	readonly baseBranch: string;
	readonly status: PipelineRunStatus;
	readonly mock: boolean;
	readonly maxConcurrency: number;
	readonly quotaStopPercent: number;
	readonly holdReason: string | null;
	readonly integrationReview: string | null;
	readonly createdAt: string;
	readonly updatedAt: string;
}

export interface PipelineModuleRecord {
	readonly runId: string;
	readonly moduleId: string;
	readonly moduleNumber: number;
	readonly wave: string;
	readonly status: PipelineModuleStatus;
	readonly attempts: number;
	readonly currentHost: string | null;
	readonly currentModel: string | null;
	readonly landedCommit: string | null;
	readonly lastError: string | null;
	readonly updatedAt: string;
}

export interface PipelineAttemptRecord {
	readonly id: number;
	readonly runId: string;
	readonly moduleId: string;
	readonly attemptNumber: number;
	readonly host: string;
	readonly model: string;
	readonly status: 'passed' | 'failed';
	readonly commitSha: string | null;
	readonly errorTail: string | null;
	readonly inputTokens: number;
	readonly outputTokens: number;
	readonly durationMs: number;
	readonly createdAt: string;
}

export interface PipelineRunSummary {
	readonly run: PipelineRunRecord;
	readonly modules: readonly PipelineModuleRecord[];
	readonly attempts: readonly PipelineAttemptRecord[];
	readonly coordinatorModelCalls: number;
	readonly oneShotCalls: {
		readonly triage: number;
		readonly integrationReview: number;
	};
	readonly totalInputTokens: number;
	readonly totalOutputTokens: number;
}

export interface PipelineOptions {
	readonly planPath: string;
	readonly trackerItem?: string;
	readonly baseBranch?: string;
	readonly dbPath?: string;
	readonly maxConcurrency?: number;
	readonly quotaStopPercent?: number;
	readonly mock?: boolean;
	readonly runner?: 'local' | 'tracker';
	readonly skipIntegrationReview?: boolean;
}

export type {
	ClaudeJsonOutput,
	CreateRunInput,
	EnvRecord,
	MockPipelineConfig,
	ModuleStatePatch,
	PipelineResumeFlags,
	PipelineRunFlags,
	QuotaGateDecision,
	RecordAttemptInput,
	TrackerPlaceCandidate,
	TrackerPlaceResponse,
	TrackerShowPayload
} from './taskPipelineAdapters.types';
