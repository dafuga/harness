// @harness-uid u_kw7hf3onif
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import type { FactoryRunModelRequest } from './factoryRun.types';
import { decodeGeminiReply } from './factoryRunGemini';
import {
	acquireMuseSlot,
	isInsideHeldMuseSlot,
	readMuseTraceStatusSince,
	recordMuseProviderDown,
	recordMuseProviderHealthy,
	recordMuseRateLimit,
	resolveMuseLimiterConfig,
	type MuseLimiterConfig
} from './factoryRunMuseLimiter';

const MUSE_MODEL_RE = /^muse-ember-[\w.-]+$/i;
const PROVIDER_DOWN_STREAM_RE = /retrying\s+meta\s+model\s+stream/i;
const PROVIDER_DOWN_5XX_RE =
	/\b(?:50[0234]|52[0-9]|overloaded|service\s+unavailable|bad\s+gateway|gateway\s+timeout|upstream\s+(?:error|unavailable|reset)|temporarily\s+unavailable|internal\s+server\s+error)\b/i;
const RATE_LIMITED_429_RE = /\b(?:429|too\s+many\s+requests|rate[-_\s]?limit(?:ed)?)\b/i;
const AUTH_REQUIRED_RE =
	/\b(?:not\s+logged\s+in|please\s+sign\s*in|sign\s*in\s+required|login\s+required|unauthenticated|unauthorized|401|expired\s+(?:token|session|auth|login)|invalid\s+(?:token|credentials|api\s*key)|auth(?:entication)?\s+(?:failed|required|expired))\b/i;
const SECRET_SCRUB_RE =
	/(?:Bearer\s+[A-Za-z0-9._~+/=-]{8,}|(?:sk|ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{10,}|sk-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{20,}|(?:api[_-]?key|token|secret|password)\s*[:=]\s*\S+)/gi;
export const MUSE_DEFAULT_TIMEOUT_MS = 240_000;
export const MUSE_CODE_PART_TIMEOUT_MS = 420_000;
const VALID_EFFORTS = new Set([
	'none',
	'minimal',
	'low',
	'medium',
	'high',
	'xhigh',
	'max',
	'ultra'
]);

export const MUSE_ENV = {
	NODE_OPTIONS: undefined,
	NODE_PATH: undefined,
	BUN_OPTIONS: undefined,
	META_API_KEY: undefined
};

function fail(code: string, message: string): never {
	throw Object.assign(new Error(`${code}: ${message}`), { code });
}

export function isMuseModel(model: string): boolean {
	return MUSE_MODEL_RE.test(model);
}

export function museReasoningEffort(effort = 'medium'): string {
	return VALID_EFFORTS.has(effort) ? effort : 'medium';
}

export function museTimeoutMsForStep(stepId?: string, overrideMs?: number): number {
	if (typeof overrideMs === 'number' && Number.isSafeInteger(overrideMs) && overrideMs > 0) {
		return overrideMs;
	}
	return stepId === 'code-part' ? MUSE_CODE_PART_TIMEOUT_MS : MUSE_DEFAULT_TIMEOUT_MS;
}

export function museExecArgs(model: string, effort: string, promptFile: string): string[] {
	return [
		'exec',
		'--model',
		model,
		'--preset',
		'empty',
		'--reasoning-effort',
		museReasoningEffort(effort),
		'--prompt-file',
		promptFile
	];
}

function scrubBase64Png(text: string): string {
	return text.replace(/iVBORw0KGgo[A-Za-z0-9+/=]{200,}/g, '[png-base64-omitted]');
}

function buildMusePrompt(prompt: string, retryNote = ''): string {
	const guard =
		'Do NOT call any tools or inspect the filesystem. Binary PNG fields are omitted in text mode: verify completeness and accuracy from the supplied DOM inventory, dimensions, sections, crops, and plan text, and return ONLY the required JSON object.';
	return [guard, scrubBase64Png(prompt), retryNote].filter(Boolean).join('\n\n');
}

function extractEventText(line: string): string {
	try {
		const ev = JSON.parse(line) as Record<string, unknown>;
		if (typeof ev.result === 'string') return ev.result;
		const payload = ev.payload as Record<string, unknown> | undefined;
		if (typeof payload?.text === 'string') return payload.text;
		if (typeof payload?.content === 'string') return payload.content;
		const msg = payload?.message as Record<string, unknown> | undefined;
		if (typeof msg?.content === 'string') return msg.content;
	} catch {
		/* non-JSON line */
	}
	return '';
}

export function extractMuseReplyText(stdout: string): string {
	const raw = stdout.trim();
	if (!raw) return '';
	const lines = raw.split(/\r?\n/).filter(Boolean);
	const isJsonl = lines.length > 1 && lines.every((l) => l.trim().startsWith('{'));
	if (!isJsonl) return raw;
	const parts = lines.map(extractEventText).filter(Boolean);
	return parts.length ? parts[parts.length - 1] : raw;
}

export function decodeMuseReply(request: FactoryRunModelRequest, stdout: string): unknown {
	const text = extractMuseReplyText(stdout);
	return decodeGeminiReply(request, text);
}

type MuseRunOptions = {
	bin: string;
	timeoutMs: number;
	limiter?: Partial<MuseLimiterConfig>;
};

function hasJsonAnswer(stdout: string): boolean {
	const text = extractMuseReplyText(stdout).trim();
	return Boolean(text && text.includes('{') && text.includes('}') && !PROVIDER_DOWN_STREAM_RE.test(text));
}

function bufferText(value: unknown): string {
	if (typeof value === 'string') return value;
	if (Buffer.isBuffer(value)) return value.toString('utf8');
	return '';
}

export function scrubMuseStderrTail(stderr: string): string {
	const lines = stderr
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean)
		.slice(-3);
	if (!lines.length) return '';
	return lines
		.join(' | ')
		.replace(SECRET_SCRUB_RE, '[redacted]')
		.slice(0, 300);
}

async function runMuseOnce(
	cwd: string,
	model: string,
	effort: string,
	prompt: string,
	opts: MuseRunOptions
): Promise<string> {
	const promptFile = join(cwd, 'muse-prompt.txt');
	await writeFile(promptFile, prompt, 'utf8');
	const lease = await acquireMuseSlot({
		...opts.limiter,
		slotMaxAgeMs: opts.limiter?.slotMaxAgeMs ?? opts.timeoutMs + 60_000
	});
	const callStartedAt = Date.now();
	let result;
	try {
		const command = new BoundedCommandAdapter();
		const args = museExecArgs(model, effort, promptFile);
		try {
			result = await command.run(opts.bin, args, {
				cwd,
				env: MUSE_ENV,
				timeoutMs: opts.timeoutMs,
				maxBuffer: 16 * 1024 * 1024
			});
		} catch (error) {
			const err = error as {
				errno?: unknown;
				code?: unknown;
				message?: unknown;
				stdout?: unknown;
				stderr?: unknown;
			} | null;
			const errno = typeof err?.errno === 'string' ? err.errno : typeof err?.code === 'string' ? err.code : '';
			const msg = error instanceof Error ? error.message : String(error ?? '');
			const capturedOut = bufferText(err?.stdout);
			const capturedErr = bufferText(err?.stderr);
			const combined = `${capturedOut}\n${capturedErr}`;
			if (errno === 'ENOENT' || /\bENOENT\b/i.test(msg)) {
				return fail('E_MODEL_NOT_FOUND', `Muse CLI (${opts.bin}) not found (ENOENT).`);
			}
			if (/timed out/i.test(msg) || errno === 'ETIMEDOUT') {
				const sawRetrying = PROVIDER_DOWN_STREAM_RE.test(combined);
				const trace = sawRetrying
					? readMuseTraceStatusSince(callStartedAt, opts.limiter?.traceDir)
					: { has429: false, has5xx: false };
				if ((RATE_LIMITED_429_RE.test(combined) || trace.has429) && !hasJsonAnswer(capturedOut)) {
					const backoff = await recordMuseRateLimit(opts.limiter);
					const secs = Math.max(1, Math.round(backoff.pauseMs / 1000));
					return fail(
						'RATE_LIMITED',
						`Muse provider rate-limited (HTTP 429); concurrency reduced to 1 with ${secs}s backoff pause, no attempt counted — run --resume once pause clears.`
					);
				}
				if ((sawRetrying || trace.has5xx) && !hasJsonAnswer(capturedOut)) {
					const down = await recordMuseProviderDown(opts.limiter);
					const secs = Math.max(1, Math.round(down.probeIntervalMs / 1000));
					return fail(
						'PROVIDER_DOWN',
						`Muse provider is down (${trace.has5xx ? 'HTTP 5xx' : 'retrying meta model stream'} until timeout); probing every ${secs}s, no attempt counted, no page fault — run --resume once provider recovers.`
					);
				}
				const secs = Math.max(1, Math.round(opts.timeoutMs / 1000));
				return fail('E_MODEL_TIMEOUT', `Muse CLI (${opts.bin}) timed out after ${secs}s.`);
			}
			return fail('E_MODEL_SPAWN', `Muse CLI (${opts.bin}) spawn error (${errno || msg || 'unknown'}).`);
		}
	} finally {
		await lease.release();
	}
	const output = result.stdout.toString('utf8');
	const stderr = String(result.stderr ?? '');
	const combined = output + '\n' + stderr;
	const stderrTail = scrubMuseStderrTail(stderr);
	if (AUTH_REQUIRED_RE.test(combined) && !hasJsonAnswer(output)) {
		return fail(
			'AUTH_REQUIRED',
			`Muse CLI sign-in required or expired${stderrTail ? `: ${stderrTail}` : ''}; sign in again before resuming.`
		);
	}
	const sawRetryingOnExit = PROVIDER_DOWN_STREAM_RE.test(combined);
	const exitTrace =
		sawRetryingOnExit || result.code !== 0
			? readMuseTraceStatusSince(callStartedAt, opts.limiter?.traceDir)
			: { has429: false, has5xx: false };
	if ((RATE_LIMITED_429_RE.test(combined) || exitTrace.has429) && !hasJsonAnswer(output)) {
		const backoff = await recordMuseRateLimit(opts.limiter);
		const secs = Math.max(1, Math.round(backoff.pauseMs / 1000));
		return fail(
			'RATE_LIMITED',
			`Muse provider rate-limited (HTTP 429); concurrency reduced to 1 with ${secs}s backoff pause, no attempt counted — run --resume once pause clears.`
		);
	}
	if (/quota|credit|limit|billing/i.test(combined) && result.code !== 0) {
		return fail('E_MODEL_LIMIT', 'Muse subscription usage limit reached.');
	}
	if (
		(sawRetryingOnExit || PROVIDER_DOWN_5XX_RE.test(combined) || exitTrace.has5xx) &&
		!hasJsonAnswer(output)
	) {
		const down = await recordMuseProviderDown(opts.limiter);
		const secs = Math.max(1, Math.round(down.probeIntervalMs / 1000));
		return fail(
			'PROVIDER_DOWN',
			`Muse provider is down${exitTrace.has5xx ? ' (HTTP 5xx)' : stderrTail ? ` (${stderrTail})` : ' (retrying meta model stream / 5xx)'}; probing every ${secs}s, no attempt counted, no page fault — run --resume once provider recovers.`
		);
	}
	if (result.code !== 0 || !extractMuseReplyText(output).trim()) {
		const detail = stderrTail ? `: ${stderrTail}` : ' (no answer)';
		return fail('E_MODEL_EXEC', `Muse subscription request failed (exit ${result.code})${detail}`);
	}
	await recordMuseProviderHealthy(opts.limiter);
	return output;
}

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
				if (waitBudgetMs > 0 && Date.now() - outageWaitStart < waitBudgetMs) {
					continue;
				}
				if (waitBudgetMs > 0) {
					const sinceIso = new Date(outageWaitStart).toISOString();
					const secs = Math.max(1, Math.round(waitBudgetMs / 1000));
					const err = new Error(
						`PROVIDER_DOWN: Muse provider remained down (waiting for provider since ${sinceIso}; exceeded ${secs}s ${useFallbackWindow ? 'fallback wait' : 'max wait'}); no attempt counted, no page fault — run --resume once provider recovers.`
					);
					Object.assign(err, {
						code: 'PROVIDER_DOWN',
						outageWaitStart,
						outageFallbackWindowExpired: useFallbackWindow
					});
					throw err;
				}
				throw error;
			}
			if (code === 'E_MODEL_TIMEOUT' && !firstTimeoutError) {
				firstTimeoutError = error;
				continue;
			}
			if (firstTimeoutError) {
				const firstMsg = firstTimeoutError instanceof Error ? firstTimeoutError.message : String(firstTimeoutError);
				const secondMsg = error instanceof Error ? error.message : String(error);
				if (error && typeof error === 'object') {
					(error as { repairAttempts?: unknown }).repairAttempts = [
						{ attempt: 0, status: 'failed', error: firstMsg },
						{ attempt: 1, status: 'failed', error: secondMsg }
					];
				}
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
	const runOpts: MuseRunOptions = {
		bin: opts?.bin?.trim() || process.env.HARNESS_MUSE_BIN?.trim() || 'muse',
		timeoutMs: museTimeoutMsForStep(request.stepId, opts?.timeoutMs),
		...(opts?.limiter ? { limiter: opts.limiter } : {})
	};
	const firstOutput = await runMuse(cwd, model, effort, buildMusePrompt(prompt), runOpts);
	try {
		return { model, costUsd: 0, data: decodeMuseReply(request, firstOutput) };
	} catch {
		const retryOutput = await runMuse(
			cwd,
			model,
			effort,
			buildMusePrompt(
				prompt,
				'Previous output failed JSON schema validation. Return ONLY a valid JSON object matching the exact top-level schema keys.'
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
		return call(
			prompt + '\nReturn only valid JSON matching the requested schema. Do not use code fences.'
		);
	}
}
