// @harness-uid u_kw7hf3onif
import type { FactoryRunModelRequest } from './factoryRun.types';
import { type MuseRunOptions, runMuseOnce } from './factoryRunMuseExec';
import {
	isInsideHeldMuseSlot,
	resolveMuseLimiterConfig,
	type MuseLimiterConfig
} from './factoryRunMuseLimiter';
import {
	buildMusePrompt,
	decodeMuseReply,
	isMuseModel,
	museReasoningEffort,
	museTimeoutMsForStep
} from './factoryRunMuseReply';

export {
	decodeMuseReply,
	extractMuseReplyText,
	isMuseModel,
	MUSE_CODE_PART_TIMEOUT_MS,
	MUSE_DEFAULT_TIMEOUT_MS,
	MUSE_ENV,
	museExecArgs,
	museReasoningEffort,
	museTimeoutMsForStep,
	scrubMuseStderrTail
} from './factoryRunMuseReply';

async function runMuse(
	cwd: string,
	model: string,
	effort: string,
	prompt: string,
	opts: MuseRunOptions
): Promise<string> {
	const cfg = resolveMuseLimiterConfig(opts.limiter);
	if (isInsideHeldMuseSlot()) {
		return runMuseOnce(cwd, model, effort, prompt, opts);
	}
	const useFallbackWindow = !cfg.skipFallbackWindow && cfg.outageFallbackWaitMs > 0;
	const waitBudgetMs = useFallbackWindow
		? cfg.outageMaxWaitMs > 0
			? Math.min(cfg.outageFallbackWaitMs, cfg.outageMaxWaitMs)
			: cfg.outageFallbackWaitMs
		: cfg.outageMaxWaitMs;
	const outageWaitStart = cfg.outageWaitStart ?? Date.now();
	let firstTimeoutError: unknown;
	for (;;) {
		try {
			return await runMuseOnce(cwd, model, effort, prompt, {
				...opts,
				limiter: { ...opts.limiter, outageWaitStart, outageMaxWaitMs: waitBudgetMs }
			});
		} catch (error) {
			const code = (error as { code?: unknown } | null)?.code;
			if (code === 'PROVIDER_DOWN') {
				if (waitBudgetMs > 0 && Date.now() - outageWaitStart < waitBudgetMs) continue;
				if (waitBudgetMs > 0) {
					const sinceIso = new Date(outageWaitStart).toISOString();
					const secs = Math.max(1, Math.round(waitBudgetMs / 1000));
					const err = new Error(
						`PROVIDER_DOWN: Muse provider remained down (waiting for provider since ${sinceIso}; exceeded ${secs}s ${useFallbackWindow ? 'fallback wait' : 'max wait'}); no attempt counted, no page fault — run --resume once provider recovers.`
					);
					Object.assign(err, { code: 'PROVIDER_DOWN', outageWaitStart, outageFallbackWindowExpired: useFallbackWindow });
					throw err;
				}
				throw error;
			}
			if (code === 'E_MODEL_TIMEOUT' && !firstTimeoutError) {
				firstTimeoutError = error;
				continue;
			}
			if (firstTimeoutError && error && typeof error === 'object') {
				const firstMsg = firstTimeoutError instanceof Error ? firstTimeoutError.message : String(firstTimeoutError);
				const secondMsg = error instanceof Error ? error.message : String(error);
				(error as { repairAttempts?: unknown }).repairAttempts = [
					{ attempt: 0, status: 'failed', error: firstMsg },
					{ attempt: 1, status: 'failed', error: secondMsg }
				];
			}
			throw error;
		}
	}
}

export async function museSubscription(
	cwd: string,
	request: FactoryRunModelRequest,
	prompt: string,
	opts?: { bin?: string; timeoutMs?: number; limiter?: Partial<MuseLimiterConfig> }
) {
	const model = request.model;
	const effort = museReasoningEffort(request.effort);
	const hasImages = Boolean(request.imagePaths?.length);
	const runOpts: MuseRunOptions = {
		bin: opts?.bin?.trim() || process.env.HARNESS_MUSE_BIN?.trim() || 'muse',
		timeoutMs: museTimeoutMsForStep(request.stepId, opts?.timeoutMs),
		...(opts?.limiter ? { limiter: opts.limiter } : {}),
		...(hasImages ? { imagePaths: request.imagePaths } : {})
	};
	const firstOutput = await runMuse(cwd, model, effort, buildMusePrompt(prompt, '', hasImages), runOpts);
	try {
		return { model, costUsd: 0, data: decodeMuseReply(request, firstOutput) };
	} catch {
		const retryOutput = await runMuse(
			cwd,
			model,
			effort,
			buildMusePrompt(
				prompt,
				'Previous output failed JSON schema validation. Return ONLY a valid JSON object matching the exact top-level schema keys.',
				hasImages
			),
			runOpts
		);
		return { model, costUsd: 0, data: decodeMuseReply(request, retryOutput) };
	}
}

// Only retry a caller's explicit schema rejection. Never replay the step or its host actions.
export async function withMuseSchemaRetry<T>(
	model: string,
	text: boolean,
	prompt: string,
	call: (input: string) => Promise<T>
): Promise<T> {
	try {
		return await call(prompt);
	} catch (error) {
		if (text || !isMuseModel(model)) throw error;
		if ((error as { code?: string } | null)?.code !== 'E_MUSE_BAD_OUTPUT') throw error;
		return call(prompt + '\nReturn only valid JSON matching the requested schema. Do not use code fences.');
	}
}
