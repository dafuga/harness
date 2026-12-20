// @harness-uid u_gd3n7v5q2r
export {
	DEFAULT_ALERT_RATIO,
	DEFAULT_MONTHLY_BUDGET_USD,
	GEMINI_DECISIONS_ENDPOINT,
	GEMINI_DECISIONS_MODEL,
	GEMINI_DECISIONS_USD_PER_MILLION_INPUT_TOKENS
} from './geminiDecisionsConstants';

export type DecisionQuestionType = 'noul' | 'choice' | 'score';

export interface DecisionNoulQuestion {
	type: 'noul';
	instructions: string;
}

export interface DecisionChoiceQuestion {
	type: 'choice';
	instructions: string;
	criteria: Record<string, string>;
}

export interface DecisionScoreQuestion {
	type: 'score';
	instructions: string;
	criteria: readonly string[] | Record<string, string>;
}

export type DecisionQuestion =
	| DecisionNoulQuestion
	| DecisionChoiceQuestion
	| DecisionScoreQuestion;

export type DecisionInputPart =
	| string
	| { type: 'text'; text: string }
	| { type: 'image'; data: string; mime_type: string }
	| { inlineData: { mimeType: string; data: string } };

export interface DecisionAnswer {
	noul?: number;
	choice?: string;
	probabilities?: Record<string, number>;
	score?: number;
	confidence: number;
}

export interface GeminiDecisionsRequest {
	trial: string;
	input: DecisionInputPart | readonly DecisionInputPart[];
	questions: Record<string, DecisionQuestion>;
	model?: string;
}

export interface GeminiDecisionsResponse {
	model: string;
	mock: boolean;
	answers: Record<string, DecisionAnswer>;
	inputTokens: number;
	estimatedUsd: number;
	latencyMs: number;
	monthlySpendUsd: number;
}

export type GeminiDecisionsMockCase =
	| 'ok'
	| 'low-confidence'
	| 'rate-limit'
	| '4xx'
	| '5xx'
	| 'timeout'
	| 'malformed'
	| 'budget-exceeded';

export interface GeminiDecisionsTransportResult {
	answers: Record<string, DecisionAnswer>;
	inputTokens: number;
}

export interface GeminiDecisionsTransport {
	readonly kind: 'mock' | 'live';
	decide(request: GeminiDecisionsRequest): Promise<GeminiDecisionsTransportResult>;
}

export interface GeminiDecisionsLedgerEntry {
	timestamp: string;
	trial: string;
	model: string;
	inputTokens: number;
	estimatedUsd: number;
	latencyMs: number;
	mock: boolean;
	status: 'ok' | 'error' | 'budget-blocked';
	errorCode?: string;
}

export interface GeminiDecisionsBudgetAlert {
	month: string;
	spendUsd: number;
	budgetUsd: number;
	ratio: number;
}

export interface GeminiDecisionsOptions {
	environment?: string;
	mock?: boolean;
	mockCase?: GeminiDecisionsMockCase;
	apiKey?: string;
	monthlyBudgetUsd?: number;
	maxRunUsd?: number;
	alertRatio?: number;
	quotaLogPath?: string;
	timeoutMs?: number;
	now?: () => Date;
	transport?: GeminiDecisionsTransport;
	fetchFn?: typeof fetch;
	onBudgetAlert?: (alert: GeminiDecisionsBudgetAlert) => void | Promise<void>;
	logger?: Pick<Console, 'info' | 'warn'>;
}
