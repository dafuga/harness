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
		const idleMs = silenceWindow(stage, unitCount);
		const deadlineMs =
			stage === 'plan' ? 110_000 : Math.max(45_000 + 35_000 * unitCount, idleMs + 35_000);
		record({
			event: 'start',
			stage,
			unit,
			unitCount,
			effort,
			model,
			sharedPrompt: Boolean(sharedPromptFile),
			idleMs,
			deadlineMs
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
				budget: sharedPromptFile ? Math.max(warmed ? 0.25 : 0.5, budget * weight) : budget * weight,
				signal: options.signal
			},
			idleMs,
			deadlineMs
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
					durationMs: Math.round(performance.now() - begin),
					reason: error.message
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

// Run A healthy p99 wall times provide a conservative upper bound on unobserved
// stream gaps. Add 15 seconds and round up to five seconds.
function silenceWindow(stage: Stage, unitCount: number): number {
	if (stage === 'plan') return 75_000;
	if (stage === 'write') return unitCount === 1 ? 60_000 : 100_000;
	if (stage === 'self-review') return unitCount === 1 ? 60_000 : 45_000;
	return 30_000;
}

function boundedSonnet(
	model: (request: ModelRequest) => Promise<ModelResult>,
	request: ModelRequest,
	idleMs: number,
	timeoutMs: number
): Promise<ModelResult> {
	const timed = new AbortController();
	const signal = AbortSignal.any([request.signal, timed.signal]);
	return new Promise((resolve, reject) => {
		const limit = setTimeout(
			() => timed.abort(new SonnetCallTimeout('Sonnet exceeded its call deadline.')),
			timeoutMs
		);
		let idle: ReturnType<typeof setTimeout> | undefined;
		const onOutput = () => {
			if (signal.aborted) return;
			clearTimeout(idle);
			idle = setTimeout(
				() =>
					timed.abort(
						new SonnetCallTimeout(
							'Sonnet produced no stream output for ' + idleMs / 1000 + ' seconds.'
						)
					),
				idleMs
			);
		};
		const cleanup = () => {
			clearTimeout(limit);
			clearTimeout(idle);
			signal.removeEventListener('abort', abort);
		};
		const abort = () => {
			cleanup();
			reject(signal.reason);
		};
		signal.addEventListener('abort', abort, { once: true });
		onOutput();
		void Promise.resolve()
			.then(() => model({ ...request, signal, onOutput }))
			.then(
				(result) => {
					cleanup();
					resolve(result);
				},
				(error) => {
					cleanup();
					reject(error);
				}
			);
	});
}
