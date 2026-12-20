import type {
	GeminiDecisionsOptions,
	GeminiDecisionsRequest,
	GeminiDecisionsTransport
} from './gemini-decisions-service/geminiDecisions.types';

export interface ResolvedConfig {
	mock: boolean;
	monthlyBudgetUsd: number;
	maxRunUsd?: number;
	alertRatio: number;
	quotaLogPath: string;
	now: () => Date;
	transport: GeminiDecisionsTransport;
	onBudgetAlert?: GeminiDecisionsOptions['onBudgetAlert'];
}

export interface CallContext {
	request: GeminiDecisionsRequest;
	model: string;
	priorSpend: number;
	startMs: number;
	timestamp: Date;
}
