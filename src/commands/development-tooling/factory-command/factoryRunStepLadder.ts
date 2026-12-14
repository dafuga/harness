// @harness-uid u_kw7hf3onif
import {
	resolveAiModelLadder,
	type FactoryAiLadderRung
} from '../../../../packages/factory-runtime/src';
import type { FactoryRunRungRecord, FactoryRunStepReceipt } from './factoryRun.types';
import { isProviderDisabled, parseDisabledProviders } from './factoryRunFallback';
import type { FactoryStepRun } from './factoryRunStep.types';

const CLIMBABLE_CODES = new Set([
	'E_CHECK_FAILED',
	'E_MOCK_RUNG_FAILED',
	'E_MUSE_CAP_REACHED',
	'E_MUSE_KEY_MISSING',
	'E_MUSE_RATE_LIMIT',
	'E_MUSE_BAD_OUTPUT'
]);

export function errorCode(error: unknown): string | undefined {
	const code = (error as { code?: unknown } | null)?.code;
	return typeof code === 'string' ? code : undefined;
}

export function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function canClimbOn(error: unknown): boolean {
	const code = errorCode(error);
	return !code || CLIMBABLE_CODES.has(code);
}

function effectiveStepLadder(run: FactoryStepRun): FactoryAiLadderRung[] {
	const { step, modelLadder, pinnedModel, disabledProviders, env } = run.deps;
	if (pinnedModel && modelLadder?.length) return modelLadder;
	const disabled = parseDisabledProviders(disabledProviders, env);
	const filterEnabled = (rungs: FactoryAiLadderRung[]) => {
		const enabled = rungs.filter((r) => !isProviderDisabled(r.model, disabled));
		if (!enabled.length) throw new Error('All step providers disabled');
		return enabled;
	};
	const stepRungs = resolveAiModelLadder(step.ai);
	if (!modelLadder?.length) return filterEnabled(stepRungs);
	const allowed = new Set(modelLadder.map((r) => r.model));
	const filtered = stepRungs.filter((r) => allowed.has(r.model));
	return filterEnabled(filtered.length > 0 ? filtered : modelLadder);
}

function passedAiReceipt(params: {
	stepId: string;
	attempt: number;
	beforeRun: number;
	beforeTokens: number;
	rung: FactoryAiLadderRung;
	rungIndex: number;
	tally: FactoryStepRun['deps']['tally'];
	outputs: Record<string, unknown>;
	rungHistory: FactoryRunRungRecord[];
}): { receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> } {
	const calls = params.tally.tokenCalls ?? [];
	const match = [...calls.slice(params.beforeTokens)]
		.reverse()
		.find((c) => c.stepId === params.stepId);
	return {
		receipt: {
			stepId: params.stepId,
			status: 'passed',
			attempts: params.attempt,
			costUsd: params.tally.costUsd - params.beforeRun,
			outputs: Object.keys(params.outputs),
			passedRung: { model: params.rung.model, effort: params.rung.effort },
			passedRungIndex: params.rungIndex,
			winningModel: match?.model ?? params.rung.model,
			rungHistory: params.rungHistory
		},
		outputs: params.outputs
	};
}

type AttemptStepFn = (
	run: FactoryStepRun,
	rung?: FactoryAiLadderRung,
	rungIndex?: number
) => Promise<Record<string, unknown>>;

async function runSingleAiRung(params: {
	run: FactoryStepRun;
	attempt: number;
	beforeRun: number;
	rung: FactoryAiLadderRung;
	rungPos: number;
	rungHistory: FactoryRunRungRecord[];
	attemptStep: AttemptStepFn;
}) {
	const { step, tally } = params.run.deps;
	const beforeRung = tally.costUsd;
	const beforeTokens = tally.tokenCalls?.length ?? 0;
	const rungIndex = params.rungHistory.length;
	try {
		const outputs = await params.attemptStep(params.run, params.rung, params.rungPos);
		const bag = (params.run.deps as { ctx?: { bag?: Record<string, unknown> } }).ctx?.bag;
		const repairs = Array.isArray(bag?._stepRepairAttempts)
			? (bag!._stepRepairAttempts as Array<{ attempt: number; status: 'passed' | 'failed'; error?: string }>)
			: undefined;
		if (bag) delete bag._stepRepairAttempts;
		if (repairs && repairs.length > 1) {
			for (const entry of repairs) {
				params.rungHistory.push({
					rungIndex: params.rungHistory.length,
					model: params.rung.model,
					effort: entry.attempt > 0 ? 'high' : params.rung.effort,
					status: entry.status,
					costUsd: entry.status === 'passed' ? tally.costUsd - beforeRung : 0,
					...(entry.error ? { error: entry.error } : {})
				});
			}
		} else {
			params.rungHistory.push({
				rungIndex,
				model: params.rung.model,
				effort: params.rung.effort,
				status: 'passed',
				costUsd: tally.costUsd - beforeRung
			});
		}
		return {
			result: passedAiReceipt({
				stepId: step.id,
				attempt: Math.max(params.attempt, params.rungHistory.length),
				beforeRun: params.beforeRun,
				beforeTokens,
				rung: params.rung,
				rungIndex: params.rungHistory.length - 1,
				tally,
				outputs,
				rungHistory: params.rungHistory
			})
		};
	} catch (error) {
		const code = errorCode(error);
		if (code === 'PROVIDER_DOWN' || code === 'RATE_LIMITED') {
			if (error && typeof error === 'object') {
				Object.assign(error, {
					outageModel: params.rung.model,
					outageEffort: params.rung.effort
				});
			}
			return { error };
		}
		const repairs = Array.isArray((error as { repairAttempts?: unknown } | null)?.repairAttempts)
			? ((error as { repairAttempts: Array<{ attempt: number; status: 'passed' | 'failed'; error?: string }> }).repairAttempts)
			: undefined;
		if (repairs && repairs.length > 1) {
			for (const entry of repairs) {
				params.rungHistory.push({
					rungIndex: params.rungHistory.length,
					model: params.rung.model,
					effort: entry.attempt > 0 ? 'high' : params.rung.effort,
					status: entry.status,
					costUsd: entry.attempt === repairs.length - 1 ? tally.costUsd - beforeRung : 0,
					error: entry.error ?? errorText(error)
				});
			}
		} else {
			params.rungHistory.push({
				rungIndex,
				model: params.rung.model,
				effort: params.rung.effort,
				status: 'failed',
				costUsd: tally.costUsd - beforeRung,
				error: errorText(error)
			});
		}
		return { error };
	}
}

export async function runAiStepLadder(params: {
	run: FactoryStepRun;
	attempt: number;
	beforeRun: number;
	priorHistory: FactoryRunRungRecord[];
	attemptStep: AttemptStepFn;
}): Promise<
	| { receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> }
	| { error: unknown; rungHistory: FactoryRunRungRecord[] }
> {
	const rungs = effectiveStepLadder(params.run);
	const rungHistory: FactoryRunRungRecord[] = [...params.priorHistory];
	let lastError: unknown;
	for (let i = 0; i < rungs.length; i += 1) {
		const outcome = await runSingleAiRung({
			run: params.run,
			attempt: params.attempt,
			beforeRun: params.beforeRun,
			rung: rungs[i],
			rungPos: i,
			rungHistory,
			attemptStep: params.attemptStep
		});
		if ('result' in outcome && outcome.result) return outcome.result;
		lastError = outcome.error;
		if (!canClimbOn(outcome.error)) return { error: outcome.error, rungHistory };
	}
	return { error: lastError, rungHistory };
}
