// @harness-uid u_ss43lbdwdu
import { join } from 'node:path';
import {
	appendLedgerEntry,
	costUsdForInputTokens,
	estimateRequestInputTokens,
	GeminiDecisionsBudgetError,
	GeminiDecisionsError,
	readMonthlySpendUsd,
	utcMonthKey
} from './gemini-decisions-service/geminiDecisionsLedger';
import {
	DEFAULT_ALERT_RATIO,
	DEFAULT_MONTHLY_BUDGET_USD,
	GEMINI_DECISIONS_MODEL,
	type GeminiDecisionsOptions,
	type GeminiDecisionsRequest,
	type GeminiDecisionsResponse,
	type GeminiDecisionsTransport
} from './gemini-decisions-service/geminiDecisions.types';
import { createLiveGeminiDecisionsTransport } from './gemini-decisions-service/liveGeminiDecisions';
import { createMockGeminiDecisionsTransport } from './gemini-decisions-service/mockGeminiDecisions';

const MAX_QUESTIONS_PER_REQUEST = 1000;
const DEFAULT_QUOTA_LOG_PATH = join('state', 'quota-log', 'gemini-decisions.jsonl');

interface ResolvedConfig {
	mock: boolean;
	monthlyBudgetUsd: number;
	maxRunUsd?: number;
	alertRatio: number;
	quotaLogPath: string;
	now: () => Date;
	transport: GeminiDecisionsTransport;
	onBudgetAlert?: GeminiDecisionsOptions['onBudgetAlert'];
}

interface CallContext {
	request: GeminiDecisionsRequest;
	model: string;
	priorSpend: number;
	startMs: number;
	timestamp: Date;
}

function isProductionEnvironment(environment?: string): boolean {
	const env = (environment ?? process.env.HARNESS_ENV ?? process.env.NODE_ENV ?? '').toLowerCase();
	return env === 'production' || env === 'prod';
}

function resolveTransport(
	options: GeminiDecisionsOptions,
	mock: boolean
): GeminiDecisionsTransport {
	if (mock) return createMockGeminiDecisionsTransport(options.mockCase);
	if (options.transport) return options.transport;
	return createLiveGeminiDecisionsTransport({
		apiKey: options.apiKey ?? process.env.GEMINI_API_KEY ?? '',
		timeoutMs: options.timeoutMs,
		fetchFn: options.fetchFn
	});
}

function resolveConfig(options: GeminiDecisionsOptions): ResolvedConfig {
	const mock = options.mock ?? process.env.HARNESS_DECISIONS_MOCK === '1';
	if (mock && isProductionEnvironment(options.environment)) {
		throw new GeminiDecisionsError(
			'Gemini Decisions mock mode cannot be enabled in production.',
			'MOCK_IN_PROD'
		);
	}
	if (mock) (options.logger ?? console).info('MOCK Gemini Decisions API enabled');
	return {
		mock,
		monthlyBudgetUsd: options.monthlyBudgetUsd ?? DEFAULT_MONTHLY_BUDGET_USD,
		maxRunUsd: options.maxRunUsd,
		alertRatio: options.alertRatio ?? DEFAULT_ALERT_RATIO,
		quotaLogPath: options.quotaLogPath ?? DEFAULT_QUOTA_LOG_PATH,
		now: options.now ?? (() => new Date()),
		transport: resolveTransport(options, mock),
		onBudgetAlert: options.onBudgetAlert
	};
}

function validateQuestions(request: GeminiDecisionsRequest): void {
	const count = Object.keys(request.questions).length;
	if (count < 1 || count > MAX_QUESTIONS_PER_REQUEST) {
		throw new GeminiDecisionsError(
			`Gemini Decisions requires 1..${MAX_QUESTIONS_PER_REQUEST} questions.`,
			'INVALID_REQUEST'
		);
	}
}

/** Cost-guarded Gemini Decisions API client with monthly cap, token ledger, and mock mode. */
export class GeminiDecisionsService {
	private readonly config: ResolvedConfig;
	private readonly alertedMonths = new Set<string>();
	private runSpendUsd = 0;

	constructor(options: GeminiDecisionsOptions = {}) {
		this.config = resolveConfig(options);
	}

	async getMonthlySpendUsd(): Promise<number> {
		return readMonthlySpendUsd(this.config.quotaLogPath, utcMonthKey(this.config.now()));
	}

	async decide(request: GeminiDecisionsRequest): Promise<GeminiDecisionsResponse> {
		validateQuestions(request);
		const timestamp = this.config.now();
		const priorSpend = await readMonthlySpendUsd(this.config.quotaLogPath, utcMonthKey(timestamp));
		const ctx: CallContext = {
			request,
			model: request.model ?? GEMINI_DECISIONS_MODEL,
			priorSpend,
			startMs: Date.now(),
			timestamp
		};
		await this.assertWithinBudget(ctx);
		return this.executeAndLog(ctx);
	}

	private async assertWithinBudget(ctx: CallContext): Promise<void> {
		if (this.config.mock) return;
		const inputTokens = estimateRequestInputTokens(ctx.request);
		const estimatedUsd = costUsdForInputTokens(inputTokens);
		const exceedsMonth = ctx.priorSpend + estimatedUsd > this.config.monthlyBudgetUsd;
		const exceedsRun =
			this.config.maxRunUsd !== undefined &&
			this.runSpendUsd + estimatedUsd > this.config.maxRunUsd;
		if (!exceedsMonth && !exceedsRun) return;
		await appendLedgerEntry(this.config.quotaLogPath, {
			timestamp: ctx.timestamp.toISOString(),
			trial: ctx.request.trial,
			model: ctx.model,
			inputTokens,
			estimatedUsd,
			latencyMs: 0,
			mock: false,
			status: 'budget-blocked',
			errorCode: 'BUDGET_EXCEEDED'
		});
		const limit = exceedsRun
			? `run cap $${this.config.maxRunUsd}`
			: `monthly cap $${this.config.monthlyBudgetUsd}`;
		throw new GeminiDecisionsBudgetError(`Gemini Decisions blocked: ${limit} exceeded.`);
	}

	private async executeAndLog(ctx: CallContext): Promise<GeminiDecisionsResponse> {
		try {
			const result = await this.config.transport.decide(ctx.request);
			const latencyMs = Math.max(0, Date.now() - ctx.startMs);
			const estimatedUsd = this.config.mock ? 0 : costUsdForInputTokens(result.inputTokens);
			await appendLedgerEntry(this.config.quotaLogPath, {
				timestamp: ctx.timestamp.toISOString(),
				trial: ctx.request.trial,
				model: ctx.model,
				inputTokens: result.inputTokens,
				estimatedUsd,
				latencyMs,
				mock: this.config.mock,
				status: 'ok'
			});
			this.runSpendUsd = Number((this.runSpendUsd + estimatedUsd).toFixed(8));
			const monthlySpendUsd = Number((ctx.priorSpend + estimatedUsd).toFixed(8));
			await this.maybeEmitAlert(utcMonthKey(ctx.timestamp), monthlySpendUsd);
			return {
				model: ctx.model,
				mock: this.config.mock,
				answers: result.answers,
				inputTokens: result.inputTokens,
				estimatedUsd,
				latencyMs,
				monthlySpendUsd
			};
		} catch (error) {
			await this.logErrorEntry(ctx, error);
			throw error;
		}
	}

	private async logErrorEntry(ctx: CallContext, error: unknown): Promise<void> {
		const errorCode = error instanceof GeminiDecisionsError ? error.code : 'REQUEST_FAILED';
		await appendLedgerEntry(this.config.quotaLogPath, {
			timestamp: ctx.timestamp.toISOString(),
			trial: ctx.request.trial,
			model: ctx.model,
			inputTokens: 0,
			estimatedUsd: 0,
			latencyMs: Math.max(0, Date.now() - ctx.startMs),
			mock: this.config.mock,
			status: 'error',
			errorCode
		});
	}

	private async maybeEmitAlert(month: string, spendUsd: number): Promise<void> {
		if (this.config.mock || !this.config.onBudgetAlert || this.alertedMonths.has(month)) return;
		const ratio = this.config.monthlyBudgetUsd > 0 ? spendUsd / this.config.monthlyBudgetUsd : 1;
		if (ratio < this.config.alertRatio) return;
		this.alertedMonths.add(month);
		await this.config.onBudgetAlert({
			month,
			spendUsd,
			budgetUsd: this.config.monthlyBudgetUsd,
			ratio
		});
	}
}
