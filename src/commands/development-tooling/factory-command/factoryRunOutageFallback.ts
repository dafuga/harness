// @harness-uid u_kw7hf3onif
import type { FactoryAiLadderRung } from '../../../../packages/factory-runtime/src';
import type {
	FactoryRunFallbackRecord,
	FactoryRunRungRecord,
	FactoryRunStepReceipt
} from './factoryRun.types';
import {
	actualStepModel,
	geminiFallbackGate,
	type RunGeminiFallbackStepOpts
} from './factoryRunFallback';
import {
	acquireMuseSlot,
	recordMuseProviderDown,
	recordMuseProviderHealthy,
	resolveMuseLimiterConfig,
	withHeldMuseSlot,
	type MuseLimiterConfig
} from './factoryRunMuseLimiter';

type StepResult = { receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> };
type ProbeOutcome =
	| { recovered: true; result: StepResult }
	| { recovered: false; error: unknown; nonOutage?: boolean };

function buildRecoveredReceipt(
	opts: RunGeminiFallbackStepOpts,
	rung: FactoryAiLadderRung,
	beforeRung: number,
	beforeTokens: number,
	outputs: Record<string, unknown>
): StepResult {
	const { step, tally } = opts.run.deps;
	const rungIndex = opts.rungHistory.length;
	const recoveredRung: FactoryRunRungRecord = {
		...rung,
		rungIndex,
		status: 'passed',
		costUsd: tally.costUsd - beforeRung
	};
	return {
		receipt: {
			stepId: step.id,
			status: 'passed',
			attempts: opts.attempt,
			costUsd: tally.costUsd - opts.before,
			outputs: Object.keys(outputs),
			passedRung: rung,
			passedRungIndex: rungIndex,
			winningModel: actualStepModel(opts.run, beforeTokens, rung.model),
			rungHistory: [...opts.rungHistory, recoveredRung]
		},
		outputs
	};
}

async function waitAndProbeEmber(
	opts: RunGeminiFallbackStepOpts,
	emberRung: FactoryAiLadderRung,
	limiterCfg: MuseLimiterConfig,
	outageWaitStart: number,
	maxWaitMs: number
): Promise<ProbeOutcome> {
	let lastError: unknown = opts.error;
	await recordMuseProviderDown(limiterCfg);
	while (Date.now() - outageWaitStart < maxWaitMs) {
		let lease: Awaited<ReturnType<typeof acquireMuseSlot>>;
		try {
			lease = await acquireMuseSlot({
				...limiterCfg,
				outageWaitStart,
				outageMaxWaitMs: maxWaitMs
			});
		} catch (waitError) {
			return { recovered: false, error: waitError };
		}
		const beforeRung = opts.run.deps.tally.costUsd;
		const beforeTokens = opts.run.deps.tally.tokenCalls?.length ?? 0;
		try {
			const outputs = await withHeldMuseSlot(lease.slotId, () =>
				opts.attemptStep(opts.run, emberRung, opts.rungHistory.length)
			);
			await recordMuseProviderHealthy(limiterCfg);
			return {
				recovered: true,
				result: buildRecoveredReceipt(opts, emberRung, beforeRung, beforeTokens, outputs)
			};
		} catch (probeError) {
			const code = (probeError as { code?: unknown } | null)?.code;
			lastError = probeError;
			if (code !== 'PROVIDER_DOWN') {
				return { recovered: false, error: probeError, nonOutage: true };
			}
			await recordMuseProviderDown(limiterCfg);
		} finally {
			await lease.release();
		}
	}
	return { recovered: false, error: lastError };
}

function failOutage(
	opts: RunGeminiFallbackStepOpts,
	error: unknown,
	blocked?: FactoryRunFallbackRecord
): StepResult {
	return opts.failedReceipt({
		stepId: opts.run.deps.step.id,
		attempt: opts.attempt,
		costUsd: opts.run.deps.tally.costUsd - opts.before,
		error,
		rungHistory: opts.rungHistory,
		...(blocked ? { fallback: blocked } : {})
	});
}

/**
 * On Ember PROVIDER_DOWN: wait up to outageFallbackWaitMs (default 5m) with single-call probing,
 * then ask geminiFallbackGate. If allowed, continue on gemini-4-hydrogen ("ember-unavailable");
 * if blocked, keep waiting for Ember up to outageMaxWaitMs (default 6h).
 */
export async function runProviderDownFallback(
	opts: RunGeminiFallbackStepOpts,
	info: { fromModel: string; reason: string },
	executeFallback: (
		opts: RunGeminiFallbackStepOpts,
		info: { fromModel: string; reason: string }
	) => Promise<StepResult>
): Promise<StepResult> {
	const limiterCfg = resolveMuseLimiterConfig(undefined, opts.run.deps.env);
	const errMeta = opts.error as {
		outageWaitStart?: number;
		outageFallbackWindowExpired?: boolean;
		outageEffort?: FactoryAiLadderRung['effort'];
	} | null;
	const outageWaitStart = errMeta?.outageWaitStart ?? Date.now();
	const lastEmber = [...opts.rungHistory].reverse().find((r) => r.model === info.fromModel);
	const emberRung: FactoryAiLadderRung = {
		model: info.fromModel,
		effort: (errMeta?.outageEffort ?? lastEmber?.effort ?? 'medium') as FactoryAiLadderRung['effort']
	};

	if (!errMeta?.outageFallbackWindowExpired && limiterCfg.outageFallbackWaitMs > 0) {
		const waitMs =
			limiterCfg.outageMaxWaitMs > 0
				? Math.min(limiterCfg.outageFallbackWaitMs, limiterCfg.outageMaxWaitMs)
				: limiterCfg.outageFallbackWaitMs;
		const phase1 = await waitAndProbeEmber(opts, emberRung, limiterCfg, outageWaitStart, waitMs);
		if (phase1.recovered) return phase1.result;
		if (phase1.nonOutage) return failOutage(opts, phase1.error);
	}

	const blocked = await geminiFallbackGate(opts.run, info, opts.rungHistory.length);
	if (!blocked) {
		return executeFallback(opts, info);
	}

	if (limiterCfg.outageMaxWaitMs > 0 && Date.now() - outageWaitStart < limiterCfg.outageMaxWaitMs) {
		const phase2 = await waitAndProbeEmber(
			opts,
			emberRung,
			limiterCfg,
			outageWaitStart,
			limiterCfg.outageMaxWaitMs
		);
		if (phase2.recovered) return phase2.result;
		return failOutage(opts, phase2.error, blocked);
	}

	return failOutage(opts, opts.error, blocked);
}
