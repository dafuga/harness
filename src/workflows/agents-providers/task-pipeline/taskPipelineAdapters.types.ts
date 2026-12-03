// @harness-uid u_4q5vmvamjy
import type { UntrustedValue } from '../../../core/agents-providers/projectAssistant.types';
import type {
	PipelineModuleStatus,
	PipelinePlan,
	PipelineQuotaReading,
	PipelineRung
} from './taskPipeline.types';

export interface QuotaGateDecision {
	readonly allowed: boolean;
	readonly reason: string | null;
	readonly reading: PipelineQuotaReading;
}

export interface TrackerPlaceCandidate {
	readonly node: string;
	readonly status: string;
	readonly fits: boolean;
	readonly reasons?: readonly string[];
}

export interface TrackerPlaceResponse {
	readonly recommended?: string | null;
	readonly ranked?: readonly TrackerPlaceCandidate[];
}

export interface CreateRunInput {
	readonly id: string;
	readonly plan: PipelinePlan;
	readonly planPath: string;
	readonly trackerItem: string;
	readonly baseBranch: string;
	readonly mock: boolean;
	readonly maxConcurrency: number;
	readonly quotaStopPercent: number;
}

export interface ModuleStatePatch {
	readonly status: PipelineModuleStatus;
	readonly attempts?: number;
	readonly currentHost?: string | null;
	readonly currentModel?: string | null;
	readonly landedCommit?: string | null;
	readonly lastError?: string | null;
}

export interface RecordAttemptInput {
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
}

export interface ClaudeJsonOutput {
	readonly result?: string;
	readonly is_error?: boolean;
	readonly duration_ms?: number;
	readonly usage?: {
		readonly input_tokens?: number;
		readonly output_tokens?: number;
		readonly cache_creation_input_tokens?: number;
		readonly cache_read_input_tokens?: number;
	};
}

export interface MockPipelineConfig {
	readonly hosts?: readonly string[];
	readonly quotaPercent?: number | ((provider: PipelineRung['provider'], call: number) => number);
	readonly failAttempts?: Readonly<Record<string, number>>;
	readonly failVerification?: Readonly<Record<string, number>>;
	readonly capacityUnavailableCalls?: number;
	readonly onLog?: (line: string) => void;
	readonly crashAfterLandedModules?: number;
}

export type EnvRecord = Readonly<Record<string, string | undefined>>;

export interface PipelineRunFlags {
	plan: string;
	tracker?: string;
	branch?: string;
	db?: string;
	maxConcurrency: number;
	quotaStop: number;
	runner: 'local' | 'tracker';
	mock?: boolean;
	skipReview?: boolean;
	json?: boolean;
}

export interface PipelineResumeFlags {
	run: string;
	db?: string;
	mock?: boolean;
	skipReview?: boolean;
	json?: boolean;
}

export interface TrackerShowPayload {
	readonly status?: string;
	readonly done_note?: string;
	readonly notes_log?: readonly { readonly at: string; readonly text: string }[];
	readonly runs?: readonly {
		readonly state?: string;
		readonly outcome?: string;
		readonly started_at?: number | null;
		readonly ended_at?: number | null;
		readonly input_tokens?: number | null;
		readonly output_tokens?: number | null;
		readonly duration_ms?: number | null;
	}[];
}

/** A raw SQLite row as read from the pipeline store. */
export type PipelineRow = Record<string, UntrustedValue>;
