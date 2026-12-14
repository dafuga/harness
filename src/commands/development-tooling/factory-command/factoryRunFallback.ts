// @harness-uid u_kw7hf3onif
import type { FactoryAiLadderRung } from '../../../../packages/factory-runtime/src';
import type {
	FactoryRunFallbackRecord,
	FactoryRunFallbackSummary,
	FactoryRunRungRecord,
	FactoryRunStepReceipt,
	FactoryRunTargetCounts
} from './factoryRun.types';
import { isGeminiModel } from './factoryRunGemini';
import { isMuseModel } from './factoryRunMuse';
import { withHydrogenSlot } from './factoryRunMuseLimiter';
import { runProviderDownFallback } from './factoryRunOutageFallback';
import { checkFreshGeminiQuota } from './factoryRunQuota';
import type { FactoryStepRun } from './factoryRunStep.types';

export const GEMINI_FALLBACK_MODEL = 'gemini-4-hydrogen';
export const GEMINI_FALLBACK_RUNG: FactoryAiLadderRung = {
	model: GEMINI_FALLBACK_MODEL,
	effort: 'medium'
};

const JUDGE_STEP_IDS = new Set([
	'test-part-and-eye-review',
	'diagnose-failures',
	'render-result-sheet',
	'check-handoff-seams',
	'run-baseline-compare'
]);

/** Judge/review steps automatically fall back to Hydrogen on E_MODEL_LIMIT even when --model pins Ember. */
export function isJudgeStep(stepId: string, factoryName?: string): boolean {
	return JUDGE_STEP_IDS.has(stepId) || factoryName === 'TestFactory';
}

const RATE_LIMIT_CODES = new Set(['E_MUSE_RATE_LIMIT', 'E_MODEL_LIMIT', 'E_RATE_LIMIT', 'RATE_LIMITED']);
const NON_FALLBACK_CODES = new Set([
	'E_PAID_CALL_IN_MOCK',
	'E_UNSAFE_REPLAY',
	'E_UNDECLARED_ACTION',
	'E_NO_SUB_FACTORY_CALLER',
	'E_SUB_FACTORY_FAILED',
	'PART_REVIEW_FAILED',
	'TEST_FACTORY_FAILED',
	'MODULE_UNIT_TESTS_FAILED',
	'E_BUDGET_CAP',
	'E_MODEL_AUTH',
	'AUTH_REQUIRED',
	'E_MODEL_NOT_FOUND',
	'INVALID_BUILD_REQUEST',
	'PLAN_CONTRADICTS_CHECKS',
	'COMMAND_FAULT'
]);

const DISABLED_FLAG_VALUES = new Set(['1', 'true']);
const PROVIDER_ALIASES: ReadonlyArray<
	readonly [matches: (lower: string) => boolean, aliases: readonly string[]]
> = [
	[isGeminiModel, ['gemini', 'antigravity']],
	[isMuseModel, ['muse', 'ember']],
	[(lower) => lower.startsWith('claude-'), ['claude']],
	[(lower) => lower.startsWith('gpt-'), ['codex', 'openai']]
];

export function parseDisabledProviders(
	disabled?: ReadonlySet<string> | readonly string[],
	env?: Record<string, string | undefined>
): Set<string> {
	const raw = [
		...(disabled ?? []),
		...(env?.HARNESS_FACTORY_DISABLED_PROVIDERS ?? '').split(','),
		...(DISABLED_FLAG_VALUES.has(env?.HARNESS_DISABLE_GEMINI ?? '') ? ['gemini'] : [])
	];
	return new Set(raw.map((item) => item.trim().toLowerCase()).filter(Boolean));
}

export function isProviderDisabled(model: string, disabled: ReadonlySet<string>): boolean {
	if (disabled.size === 0) return false;
	const lower = model.toLowerCase();
	if (disabled.has(lower)) return true;
	return PROVIDER_ALIASES.some(
		([matches, aliases]) => matches(lower) && aliases.some((alias) => disabled.has(alias))
	);
}

export function isRateLimitError(error: unknown): boolean {
	const err = error as { code?: unknown; status?: unknown; statusCode?: unknown } | null;
	const code = typeof err?.code === 'string' ? err.code : '';
	if (RATE_LIMIT_CODES.has(code)) return true;
	if (err?.status === 429 || err?.statusCode === 429 || err?.status === 503 || err?.statusCode === 503) return true;
	const msg = error instanceof Error ? error.message : String(error ?? '');
	return /\b(?:429|503)\b|rate[-_ ]limit|too many requests|service unavailable/i.test(msg);
}

export function emberFallbackReason(
	rungHistory: FactoryRunRungRecord[],
	error: unknown
): { fromModel: string; reason: string } | undefined {
	const errObj = error as { code?: unknown; outageModel?: unknown } | null;
	const code = errObj?.code;
	if (typeof code === 'string' && NON_FALLBACK_CODES.has(code)) return undefined;
	if (rungHistory.some((r) => isGeminiModel(r.model))) return undefined;
	const emberRung = [...rungHistory]
		.reverse()
		.find((r) => isMuseModel(r.model) && r.status === 'failed');
	const outageModel =
		code === 'PROVIDER_DOWN' && typeof errObj?.outageModel === 'string' && isMuseModel(errObj.outageModel)
			? errObj.outageModel
			: undefined;
	const fromModel = emberRung?.model ?? outageModel;
	if (!fromModel) return undefined;
	return {
		fromModel,
		reason:
			code === 'PROVIDER_DOWN'
				? 'ember-unavailable'
				: isRateLimitError(error)
					? 'ember-rate-limited'
					: code === 'E_MODEL_TIMEOUT'
						? 'ember-timed-out'
						: 'ember-repairs-exhausted'
	};
}

export function actualStepModel(run: FactoryStepRun, beforeTokens: number, fallbackModel: string) {
	const calls = (run.deps.tally.tokenCalls ?? []).slice(beforeTokens);
	return [...calls].reverse().find((c) => c.stepId === run.deps.step.id)?.model ?? fallbackModel;
}

export async function geminiFallbackGate(
	run: FactoryStepRun,
	info: { fromModel: string; reason: string },
	priorAttempts: number
): Promise<FactoryRunFallbackRecord | undefined> {
	const { pinnedModel, maxModel, disabledProviders, env, geminiQuotaCheck } = run.deps;
	const block = (blockedReason: string): FactoryRunFallbackRecord => ({
		triggered: false,
		...info,
		toModel: GEMINI_FALLBACK_MODEL,
		priorAttempts,
		status: 'blocked',
		blockedReason
	});
	const judgeRateLimit =
		info.reason === 'ember-rate-limited' && isJudgeStep(run.deps.step.id, run.deps.factoryName);
	const slotOverflow = info.reason === 'ember-slots-full';
	const explicitHydrogenCap = Boolean(maxModel && maxModel.startsWith(GEMINI_FALLBACK_MODEL));
	if (!judgeRateLimit && !slotOverflow && !explicitHydrogenCap && (pinnedModel || maxModel)) {
		return block('explicit-model-cap');
	}
	if (isProviderDisabled(GEMINI_FALLBACK_MODEL, parseDisabledProviders(disabledProviders, env))) {
		return block('provider-disabled: gemini');
	}
	const quota = geminiQuotaCheck ? await geminiQuotaCheck() : await checkFreshGeminiQuota({ env });
	return quota.allowed ? undefined : block(quota.reason);
}

export type RunGeminiFallbackStepOpts = {
	run: FactoryStepRun;
	attempt: number;
	before: number;
	error: unknown;
	rungHistory: FactoryRunRungRecord[];
	attemptStep: (
		run: FactoryStepRun,
		rung: FactoryAiLadderRung,
		rungIndex: number
	) => Promise<Record<string, unknown>>;
	errorText: (error: unknown) => string;
	failedReceipt: (info: {
		stepId: string;
		attempt: number;
		costUsd: number;
		error: unknown;
		rungHistory?: FactoryRunRungRecord[];
		fallback?: FactoryRunFallbackRecord;
	}) => { receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> };
};

async function executeGeminiFallbackAttempt(
	opts: RunGeminiFallbackStepOpts,
	info: { fromModel: string; reason: string }
): Promise<{ receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> }> {
	const { run, attempt, before, rungHistory } = opts;
	const { step, tally } = run.deps;
	const rungIndex = rungHistory.length;
	const beforeRung = tally.costUsd;
	const beforeTokens = tally.tokenCalls?.length ?? 0;
	const base = { ...info, toModel: GEMINI_FALLBACK_MODEL, priorAttempts: rungIndex };
	const makeRung = (status: 'passed' | 'failed', err?: unknown): FactoryRunRungRecord => ({
		...GEMINI_FALLBACK_RUNG,
		rungIndex,
		status,
		costUsd: tally.costUsd - beforeRung,
		...(err === undefined ? {} : { error: opts.errorText(err) })
	});
	try {
		const outputs = await withHydrogenSlot(
			undefined,
			() => opts.attemptStep(run, GEMINI_FALLBACK_RUNG, rungIndex),
			run.deps.env
		);
		return {
			receipt: {
				stepId: step.id,
				status: 'passed',
				attempts: attempt + 1,
				costUsd: tally.costUsd - before,
				outputs: Object.keys(outputs),
				passedRung: GEMINI_FALLBACK_RUNG,
				passedRungIndex: rungIndex,
				winningModel: actualStepModel(run, beforeTokens, GEMINI_FALLBACK_MODEL),
				rungHistory: [...rungHistory, makeRung('passed')],
				fallback: { ...base, triggered: true, status: 'passed' }
			},
			outputs
		};
	} catch (fallbackError) {
		return opts.failedReceipt({
			stepId: step.id,
			attempt: attempt + 1,
			costUsd: tally.costUsd - before,
			error: fallbackError,
			rungHistory: [...rungHistory, makeRung('failed', fallbackError)],
			fallback: { ...base, triggered: true, status: 'failed' }
		});
	}
}

export async function runGeminiFallbackStep(
	opts: RunGeminiFallbackStepOpts
): Promise<{ receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> }> {
	const { run, attempt, before, error, rungHistory } = opts;
	const { step, tally } = run.deps;
	const info = emberFallbackReason(rungHistory, error);
	if (info?.reason === 'ember-unavailable') {
		return runProviderDownFallback(opts, info, executeGeminiFallbackAttempt);
	}
	const blocked = info ? await geminiFallbackGate(run, info, rungHistory.length) : undefined;
	if (!info || blocked) {
		return opts.failedReceipt({
			stepId: step.id,
			attempt,
			costUsd: tally.costUsd - before,
			error,
			rungHistory,
			...(blocked ? { fallback: blocked } : {})
		});
	}
	return executeGeminiFallbackAttempt(opts, info);
}

export function summarizeTargetCounts(steps: FactoryRunStepReceipt[]): {
	targetCounts: Record<string, FactoryRunTargetCounts>;
	fallbackSummary: FactoryRunFallbackSummary;
} {
	const targetCounts: Record<string, FactoryRunTargetCounts> = {};
	const bump = (target: string, field: keyof FactoryRunTargetCounts) => {
		(targetCounts[target] ??= { attempts: 0, passed: 0, failed: 0, fallbacks: 0 })[field] += 1;
	};
	const fallbackSummary: FactoryRunFallbackSummary = {
		triggered: 0,
		passed: 0,
		failed: 0,
		blocked: 0,
		byTarget: targetCounts
	};
	for (const step of steps) {
		for (const rung of step.rungHistory ?? []) {
			bump(rung.model, 'attempts');
			bump(rung.model, rung.status === 'passed' ? 'passed' : 'failed');
		}
		if (!step.fallback) continue;
		if (step.fallback.triggered) {
			fallbackSummary.triggered += 1;
			bump(step.fallback.toModel, 'fallbacks');
		}
		fallbackSummary[step.fallback.status] += 1;
	}
	return { targetCounts, fallbackSummary };
}
