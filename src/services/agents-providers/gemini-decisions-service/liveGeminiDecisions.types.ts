import type { DecisionAnswer } from './geminiDecisions.types';

export interface LiveDecisionsOptions {
	apiKey: string;
	timeoutMs?: number;
	fetchFn?: typeof fetch;
}

export interface RawDecisionsPayload {
	answers?: Record<string, DecisionAnswer>;
	usage?: { total_input_tokens?: number; total_tokens?: number };
	usageMetadata?: { promptTokenCount?: number };
}
