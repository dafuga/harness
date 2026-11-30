// @harness-uid u_h2cj5iwl23
import type { z } from 'zod';
import { expectedModel, matchesModel } from './liveAdapters';
import type {
	ModelRequest,
	ModelResult,
	PipelineModelContext,
	PipelineRun,
	Stage
} from './pipeline.types';

export function modelCaller(units: number, context: PipelineModelContext): PipelineRun['call'] {
	const { options, io, record, prefix, cache } = context;
	const budget = callBudget(options.budget, units);
	const sessionCosts = new Map<string, number>();
	return async <T>(
		stage: Stage,
		schema: z.ZodType<T>,
		prompt: string,
		unit?: string,
		{
			unitCount = 1,
			effort,
			resume,
			onSession
		}: NonNullable<Parameters<PipelineRun['call']>[4]> = {}
	) => {
		options.signal.throwIfAborted();
		const model = expectedModel(stage);
		const sharedPromptFile = stage === 'write' || stage === 'self-review' ? prefix() : undefined;
		const key = model + ':' + (effort ?? 'medium');
		const warmed = sharedPromptFile ? cache.get(key) : undefined;
		if (warmed) await warmed;
		options.signal.throwIfAborted();
		const begin = performance.now();
		record({
			event: 'start',
			stage,
			unit,
			unitCount,
			effort,
			model,
			sharedPrompt: Boolean(sharedPromptFile)
		});
		io.report(`${stage} ${unit ?? options.feature.id} · ${expectedModel(stage)}`);
		const needed = stage === 'plan' || stage === 'arbitrate' ? units : unitCount;
		const weight = stage === 'shape' ? needed * 2 : needed;
		const pending = boundedSonnet(
			io.model,
			{
				stage,
				schema,
				prompt,
				sharedPromptFile,
				effort,
				resume,
				unit,
				budget: budget * weight,
				signal: options.signal
			},
			45_000 + 35_000 * unitCount
		);
		if (sharedPromptFile && !warmed)
			cache.set(
				key,
				pending.then(
					() => undefined,
					() => undefined
				)
			);
		const result = await pending.catch((error: unknown) => {
			if (error instanceof SonnetCallTimeout)
				record({
					event: 'model-timeout',
					stage,
					unit,
					unitCount,
					effort,
					durationMs: Math.round(performance.now() - begin)
				});
			throw error;
		});
		if (!matchesModel(result.model, model)) throw new Error('Unexpected model for ' + stage);
		const prior = resume ? (sessionCosts.get(resume) ?? 0) : 0;
		if (result.sessionId) sessionCosts.set(result.sessionId, result.costUsd);
		record({
			event: 'finish',
			stage,
			unit,
			unitCount,
			effort,
			model: result.model,
			costUsd: Math.max(0, result.costUsd - prior),
			sessionCostUsd: result.sessionId ? result.costUsd : undefined,
			usage: result.usage,
			sessionId: result.sessionId,
			durationMs: Math.round(performance.now() - begin)
		});
		onSession?.(result.sessionId);
		return schema.parse(result.data);
	};
}

function callBudget(total: number, units: number) {
	// Cover planning and arbitration, two owner publications with one shape correction each,
	// and drafts plus in-session reviews and targeted repairs across both passes.
	return total / (18 * units);
}

export class SonnetCallTimeout extends Error {}

function boundedSonnet(
	model: (request: ModelRequest) => Promise<ModelResult>,
	request: ModelRequest,
	timeoutMs: number
): Promise<ModelResult> {
	const deadline = AbortSignal.timeout(timeoutMs);
	const signal = AbortSignal.any([request.signal, deadline]);
	return new Promise((resolve, reject) => {
		const abort = () =>
			reject(
				request.signal.aborted
					? request.signal.reason
					: new SonnetCallTimeout('Sonnet exceeded its call deadline.')
			);
		signal.addEventListener('abort', abort, { once: true });
		void Promise.resolve()
			.then(() => model({ ...request, signal }))
			.then(resolve, reject)
			.finally(() => {
				signal.removeEventListener('abort', abort);
			});
	});
}
