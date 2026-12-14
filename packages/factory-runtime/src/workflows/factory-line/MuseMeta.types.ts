// @harness-uid u_nt5bzb473t
import type { z } from 'zod';

export type MuseMetaErrorCode =
	| 'E_PAID_CALL_IN_MOCK'
	| 'E_MUSE_KEY_MISSING'
	| 'E_MUSE_CAP_REACHED'
	| 'E_MUSE_RATE_LIMIT'
	| 'E_MUSE_HTTP_ERROR'
	| 'E_MUSE_BAD_OUTPUT';

export interface MuseModelPricing {
	inputPerMillionUsd: number;
	cachedInputPerMillionUsd: number;
	outputPerMillionUsd: number;
}

export interface MuseTokenUsage {
	inputTokens: number;
	cachedInputTokens?: number;
	outputTokens: number;
}

export interface MuseSpendStatus {
	spentUsd: number;
	capUsd: number;
	remainingUsd: number;
	warningThresholdUsd: number;
	capWarning: boolean;
	capReached: boolean;
}

export interface MuseSpendCapOptions {
	capUsd?: number;
	warningRatio?: number;
	ledgerPath?: string;
}

export type MuseOutputMode = 'json' | 'text';

export interface MuseStructuredRequest<T = unknown> {
	model: string;
	prompt: string;
	systemPrompt?: string;
	schema?: z.ZodType<T>;
	maxBudgetUsd?: number;
	maxTokens?: number;
	temperature?: number;
	outputMode?: MuseOutputMode;
	signal?: AbortSignal;
}

export interface MuseStructuredResponse<T = unknown> {
	model: string;
	data: T;
	rawText: string;
	usage: MuseTokenUsage;
	costUsd: number;
	spend: MuseSpendStatus;
}

export interface MuseMetaAdapterOptions {
	keyFilePath?: string;
	baseUrl?: string;
	capUsd?: number;
	spendCap?: MuseSpendCapTrackerLike;
	fetchImpl?: typeof globalThis.fetch;
	mock?: boolean;
	env?: Record<string, string | undefined>;
}

export interface MuseSpendCapTrackerLike {
	status(): MuseSpendStatus;
	assertCanSpend(estimatedUsd?: number): MuseSpendStatus;
	recordSpend(costUsd: number): MuseSpendStatus;
}
