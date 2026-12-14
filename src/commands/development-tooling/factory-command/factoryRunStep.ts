// @harness-uid u_kw7hf3onif
import type { FactoryAiLadderRung, FactoryStep } from '../../../../packages/factory-runtime/src';
import { attemptLimit } from '../../../../packages/factory-runtime/src/workflows/factory-line/factoryLinePlan';
import type {
	FactoryRunFallbackRecord,
	FactoryRunRungRecord,
	FactoryRunStepReceipt
} from './factoryRun.types';
import { factoryRunDeps } from './factoryRunDeps';
import { isRateLimitError, runGeminiFallbackStep } from './factoryRunFallback';
import type { FactoryStepRun } from './factoryRunStep.types';
import { errorCode, errorText, runAiStepLadder } from './factoryRunStepLadder';
import { extractJudgeImageProof } from './factoryRunUiJudgeImages';

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// The generated UI loader treats an alias containing “approved” as approval evidence.
// Preserve its first-present selection, then send only the neutral name for that value.
function stepArguments({ input, deps: { step } }: FactoryStepRun) {
	const primary = 'approved page or module design manifest';
	if (step.id !== 'load-and-capture' || !step.inputs?.includes(primary)) return input;
	const aliases = [
		primary,
		'approvedPageOrModuleDesignManifest',
		...'designManifest manifestPath designManifestPath manifest pageOrModuleManifest approvedManifest path'.split(
			' '
		)
	];
	const key = aliases.find((name) => Object.hasOwn(input, name));
	if (!key?.startsWith('approved')) return input;
	const normalized: Record<string, unknown> = { ...input, designManifest: input[key] };
	for (const alias of aliases) if (alias.startsWith('approved')) delete normalized[alias];
	return normalized;
}

/** One call of the step's `execute<Name>` with fresh deps; a non-object result is refused. */
async function attemptStep(
	run: FactoryStepRun,
	rung?: FactoryAiLadderRung,
	rungIndex?: number
): Promise<Record<string, unknown>> {
	const paidModel =
		rung && run.deps.paidModelForRung ? run.deps.paidModelForRung(rung) : run.deps.paidModel;
	const deps = factoryRunDeps({
		...run.deps,
		paidModel,
		rung,
		rungIndex,
		model: run.loaded.model,
		actions: run.loaded.actions
	});
	const result = await run.loaded.fn(stepArguments(run), deps);
	if (!isRecord(result)) {
		throw Object.assign(new Error('E_BAD_OUTPUT: step returned no outputs object'), {
			code: 'E_BAD_OUTPUT'
		});
	}
	return result;
}

function failedReceipt(info: {
	stepId: string;
	attempt: number;
	costUsd: number;
	error: unknown;
	status?: 'failed' | 'command fault';
	rungHistory?: FactoryRunRungRecord[];
	fallback?: FactoryRunFallbackRecord;
}): { receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> } {
	const code = errorCode(info.error);
	const isCommandFault = info.status === 'command fault';
	return {
		receipt: {
			stepId: info.stepId,
			status: info.status ?? 'failed',
			attempts: isCommandFault || code === 'PROVIDER_DOWN' || code === 'RATE_LIMITED' ? 0 : info.attempt,
			costUsd: info.costUsd,
			outputs: [],
			...(info.rungHistory ? { rungHistory: info.rungHistory } : {}),
			...(info.fallback ? { fallback: info.fallback } : {}),
			error: errorText(info.error),
			errorCode: code ?? (isCommandFault ? 'COMMAND_FAULT' : undefined)
		},
		outputs: {}
	};
}

function shouldStopRetrying(error: unknown, attempt: number, limit: number): boolean {
	return isRateLimitError(error) || Boolean(errorCode(error)) || attempt === limit;
}

async function handleStepFailure(params: {
	run: FactoryStepRun;
	attempt: number;
	before: number;
	beforeModelCalls: number;
	error: unknown;
	rungHistory: FactoryRunRungRecord[];
}) {
	const { step, tally } = params.run.deps;
	const code = errorCode(params.error);
	if (step.kind === 'ai' && tally.modelCalls === params.beforeModelCalls && code !== 'PART_REVIEW_FAILED') {
		return failedReceipt({
			stepId: step.id,
			attempt: 0,
			costUsd: tally.costUsd - params.before,
			status: 'command fault',
			error: params.error
		});
	}
	if (step.kind === 'ai') {
		return runGeminiFallbackStep({
			run: params.run,
			attempt: Math.max(params.attempt, params.rungHistory.length),
			before: params.before,
			error: params.error,
			rungHistory: params.rungHistory,
			attemptStep,
			errorText,
			failedReceipt
		});
	}
	return failedReceipt({
		stepId: step.id,
		attempt: Math.max(params.attempt, params.rungHistory.length),
		costUsd: tally.costUsd - params.before,
		error: params.error,
		rungHistory: params.rungHistory.length > 0 ? params.rungHistory : undefined
	});
}

function pickStepString(outputs: Record<string, unknown>, keys: readonly string[]): string | undefined {
	for (const key of keys) {
		const direct = outputs[key];
		if (typeof direct === 'string' && direct.trim()) return direct.trim();
	}
	for (const value of Object.values(outputs)) {
		if (!value || typeof value !== 'object') continue;
		const rec = value as Record<string, unknown>;
		for (const key of keys) {
			const nested = rec[key];
			if (typeof nested === 'string' && nested.trim()) return nested.trim();
		}
		const shots = rec['screenshots'];
		if (Array.isArray(shots) && shots.length > 0 && shots[0] && typeof shots[0] === 'object') {
			const shot = shots[0] as Record<string, unknown>;
			for (const key of keys) {
				const fromShot = shot[key];
				if (typeof fromShot === 'string' && fromShot.trim()) return fromShot.trim();
			}
		}
	}
	return undefined;
}

function attachEyeReviewProof(
	stepId: string,
	res: { receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> }
): { receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> } {
	const testHost = pickStepString(res.outputs, ['testHost', 'host', 'capturedHost']);
	const codeSha256 = pickStepString(res.outputs, ['codeSha256']);
	const planSha256 = pickStepString(res.outputs, ['planSha256']);
	const planCommit = pickStepString(res.outputs, ['planCommit']);
	let receipt: FactoryRunStepReceipt = {
		...res.receipt,
		...(testHost ? { testHost } : {}),
		...(codeSha256 ? { codeSha256 } : {}),
		...(planSha256 ? { planSha256 } : {}),
		...(planCommit ? { planCommit } : {})
	};
	if (stepId === 'test-part-and-eye-review' && receipt.status === 'passed') {
		const judgeImageProof = extractJudgeImageProof(res.outputs);
		if (judgeImageProof) receipt = { ...receipt, judgeImageProof };
	}
	return { ...res, receipt };
}

/**
 * Runs one step through its tries (factory-runtime attemptLimit: retries.maxAttempts or retry:N).
 * AI steps climb their resolved model ladder on check failures; fatal coded errors stand immediately.
 */
export async function runFactoryRunStep(
	run: FactoryStepRun
): Promise<{ receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> }> {
	const { step, tally } = run.deps;
	const scopedRun: FactoryStepRun = {
		...run,
		deps: { ...run.deps, stepActionCache: step.kind === 'ai' ? new Map() : undefined }
	};
	const limit = attemptLimit(step as unknown as FactoryStep);
	const before = tally.costUsd;
	const beforeModelCalls = tally.modelCalls;
	let rungHistory: FactoryRunRungRecord[] = [];
	let last: unknown;
	for (let attempt = 1; attempt <= limit; attempt += 1) {
		const res =
			step.kind === 'ai'
				? await runAiStepLadder({
						run: scopedRun,
						attempt,
						beforeRun: before,
						priorHistory: rungHistory,
						attemptStep
					})
				: await runCodeStepAttempt(scopedRun, attempt, before);
		if ('receipt' in res) return attachEyeReviewProof(step.id, res);
		if (errorCode(res.error) === 'SMOKE_MODEL_STOP') throw res.error;
		last = res.error;
		if (res.rungHistory) rungHistory = res.rungHistory;
		if (shouldStopRetrying(res.error, attempt, limit)) {
			const handled = await handleStepFailure({
				run: scopedRun,
				attempt,
				before,
				beforeModelCalls,
				error: res.error,
				rungHistory
			});
			return attachEyeReviewProof(step.id, handled);
		}
		await run.sleep(step.retries?.backoffMs ?? 0);
	}
	throw last;
}

async function runCodeStepAttempt(
	run: FactoryStepRun,
	attempt: number,
	before: number
): Promise<
	| { receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> }
	| { error: unknown; rungHistory?: undefined }
> {
	const { step, tally } = run.deps;
	try {
		const outputs = await attemptStep(run);
		const costUsd = tally.costUsd - before;
		const receipt = { stepId: step.id, status: 'passed' as const, attempts: attempt, costUsd };
		return { receipt: { ...receipt, outputs: Object.keys(outputs) }, outputs };
	} catch (error) {
		return { error };
	}
}
