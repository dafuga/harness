// @harness-uid u_hm2lqftabh
import type { PipelineStore } from './pipelineStore';
import type { PipelineAdapters, PipelinePlan } from './taskPipeline.types';

export interface EngineContext {
	readonly store: PipelineStore;
	readonly plan: PipelinePlan;
	readonly adapters: PipelineAdapters;
	readonly runId: string;
	readonly trackerItem: string;
	readonly baseBranch: string;
	readonly maxConcurrency: number;
	readonly quotaStopPercent: number;
	readonly skipIntegrationReview: boolean;
	readonly triageHints: Map<string, string>;
	readonly failureHistory: Map<string, string[]>;
	triageCalls: number;
	integrationCalls: number;
	oneShotInputTokens: number;
	oneShotOutputTokens: number;
}
