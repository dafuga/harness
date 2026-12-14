import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import {
	acquireMuseSlot,
	readMuseTraceStatusSince,
	recordMuseProviderDown,
	recordMuseProviderHealthy,
	recordMuseRateLimit,
	type MuseLimiterConfig
} from './factoryRunMuseLimiter';
import {
	AUTH_REQUIRED_RE,
	bufferText,
	extractMuseReplyText,
	failMuse,
	hasJsonAnswer,
	MUSE_ENV,
	museExecArgs,
	PROVIDER_DOWN_5XX_RE,
	PROVIDER_DOWN_STREAM_RE,
	RATE_LIMITED_429_RE,
	scrubMuseStderrTail
} from './factoryRunMuseReply';

export type MuseRunOptions = {
	bin: string;
	timeoutMs: number;
	limiter?: Partial<MuseLimiterConfig>;
	imagePaths?: readonly string[];
};

async function handleSpawnFailure(
	error: unknown,
	callStartedAt: number,
	opts: MuseRunOptions
): Promise<never> {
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
		return failMuse('E_MODEL_NOT_FOUND', `Muse CLI (${opts.bin}) not found (ENOENT).`);
	}
	if (/timed out/i.test(msg) || errno === 'ETIMEDOUT') {
		const sawRetrying = PROVIDER_DOWN_STREAM_RE.test(combined);
		const trace = sawRetrying
			? readMuseTraceStatusSince(callStartedAt, opts.limiter?.traceDir)
			: { has429: false, has5xx: false };
		if ((RATE_LIMITED_429_RE.test(combined) || trace.has429) && !hasJsonAnswer(capturedOut)) {
			const backoff = await recordMuseRateLimit(opts.limiter);
			const secs = Math.max(1, Math.round(backoff.pauseMs / 1000));
			return failMuse(
				'RATE_LIMITED',
				`Muse provider rate-limited (HTTP 429); concurrency reduced to 1 with ${secs}s backoff pause, no attempt counted — run --resume once pause clears.`
			);
		}
		if ((sawRetrying || trace.has5xx) && !hasJsonAnswer(capturedOut)) {
			const down = await recordMuseProviderDown(opts.limiter);
			const secs = Math.max(1, Math.round(down.probeIntervalMs / 1000));
			return failMuse(
				'PROVIDER_DOWN',
				`Muse provider is down (${trace.has5xx ? 'HTTP 5xx' : 'retrying meta model stream'} until timeout); probing every ${secs}s, no attempt counted, no page fault — run --resume once provider recovers.`
			);
		}
		const secs = Math.max(1, Math.round(opts.timeoutMs / 1000));
		return failMuse('E_MODEL_TIMEOUT', `Muse CLI (${opts.bin}) timed out after ${secs}s.`);
	}
	return failMuse('E_MODEL_SPAWN', `Muse CLI (${opts.bin}) spawn error (${errno || msg || 'unknown'}).`);
}

export async function runMuseOnce(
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
		const args = museExecArgs(model, effort, promptFile, opts.imagePaths);
		try {
			result = await command.run(opts.bin, args, {
				cwd,
				env: MUSE_ENV,
				timeoutMs: opts.timeoutMs,
				maxBuffer: 16 * 1024 * 1024
			});
		} catch (error) {
			return await handleSpawnFailure(error, callStartedAt, opts);
		}
	} finally {
		await lease.release();
	}
	const output = result.stdout.toString('utf8');
	const stderr = String(result.stderr ?? '');
	const combined = output + '\n' + stderr;
	const stderrTail = scrubMuseStderrTail(stderr);
	if (AUTH_REQUIRED_RE.test(combined) && !hasJsonAnswer(output)) {
		return failMuse(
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
		return failMuse(
			'RATE_LIMITED',
			`Muse provider rate-limited (HTTP 429); concurrency reduced to 1 with ${secs}s backoff pause, no attempt counted — run --resume once pause clears.`
		);
	}
	if (/quota|credit|limit|billing/i.test(combined) && result.code !== 0) {
		return failMuse('E_MODEL_LIMIT', 'Muse subscription usage limit reached.');
	}
	if ((sawRetryingOnExit || PROVIDER_DOWN_5XX_RE.test(combined) || exitTrace.has5xx) && !hasJsonAnswer(output)) {
		const down = await recordMuseProviderDown(opts.limiter);
		const secs = Math.max(1, Math.round(down.probeIntervalMs / 1000));
		return failMuse(
			'PROVIDER_DOWN',
			`Muse provider is down${exitTrace.has5xx ? ' (HTTP 5xx)' : stderrTail ? ` (${stderrTail})` : ' (retrying meta model stream / 5xx)'}; probing every ${secs}s, no attempt counted, no page fault — run --resume once provider recovers.`
		);
	}
	if (result.code !== 0 || !extractMuseReplyText(output).trim()) {
		const detail = stderrTail ? `: ${stderrTail}` : ' (no answer)';
		return failMuse('E_MODEL_EXEC', `Muse subscription request failed (exit ${result.code})${detail}`);
	}
	await recordMuseProviderHealthy(opts.limiter);
	return output;
}
