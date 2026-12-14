import { homedir } from 'node:os';
import { join } from 'node:path';
import type { MuseLimiterConfig } from './factoryRunMuseLimiter.types';

export const MUSE_MAX_CONCURRENCY = 3;
export const HYDROGEN_MAX_CONCURRENCY = 3;
export const MUSE_BACKOFF_INITIAL_MS = 30_000;
export const MUSE_BACKOFF_MAX_MS = 300_000;
export const MUSE_QUIET_RECOVERY_MS = 600_000;
export const MUSE_OUTAGE_PROBE_INTERVAL_MS = 150_000;
export const MUSE_OUTAGE_FALLBACK_WAIT_MS = 5 * 60 * 1000;
export const MUSE_OUTAGE_MAX_WAIT_MS = 6 * 60 * 60 * 1000;
export const MUSE_OUTAGE_RAMP_STEP_MS = 180_000;

function envInt(
	name: string,
	fallback: number,
	min: number,
	env: Record<string, string | undefined> = process.env
): number {
	const raw = (env[name] ?? process.env[name])?.trim();
	if (!raw) return fallback;
	const n = Number(raw);
	return Number.isSafeInteger(n) && n >= min ? n : fallback;
}

export function resolveMuseLimiterConfig(
	overrides?: Partial<MuseLimiterConfig>,
	env: Record<string, string | undefined> = process.env
): MuseLimiterConfig {
	const inVitest = (env.VITEST ?? process.env.VITEST) === 'true';
	const defaultFallbackWait = inVitest ? 0 : MUSE_OUTAGE_FALLBACK_WAIT_MS;
	const defaultOutageMaxWait = inVitest ? 0 : MUSE_OUTAGE_MAX_WAIT_MS;
	return {
		stateDir:
			overrides?.stateDir?.trim() ||
			env.HARNESS_MUSE_LIMITER_DIR?.trim() ||
			process.env.HARNESS_MUSE_LIMITER_DIR?.trim() ||
			join(homedir(), '.harness', 'muse-limiter'),
		traceDir:
			overrides?.traceDir?.trim() ||
			env.HARNESS_MUSE_TRACE_DIR?.trim() ||
			process.env.HARNESS_MUSE_TRACE_DIR?.trim() ||
			join(homedir(), '.local', 'share', 'muse', 'local-tracing', 'bootstrap'),
		maxConcurrency: overrides?.maxConcurrency ?? envInt('HARNESS_MUSE_MAX_CONCURRENCY', MUSE_MAX_CONCURRENCY, 1, env),
		initialBackoffMs: overrides?.initialBackoffMs ?? MUSE_BACKOFF_INITIAL_MS,
		maxBackoffMs: overrides?.maxBackoffMs ?? MUSE_BACKOFF_MAX_MS,
		quietRecoveryMs: overrides?.quietRecoveryMs ?? MUSE_QUIET_RECOVERY_MS,
		outageProbeIntervalMs:
			overrides?.outageProbeIntervalMs ?? envInt('HARNESS_MUSE_OUTAGE_PROBE_MS', MUSE_OUTAGE_PROBE_INTERVAL_MS, 1, env),
		outageFallbackWaitMs:
			overrides?.outageFallbackWaitMs ?? envInt('HARNESS_MUSE_OUTAGE_FALLBACK_WAIT_MS', defaultFallbackWait, 0, env),
		outageMaxWaitMs:
			overrides?.outageMaxWaitMs ?? envInt('HARNESS_MUSE_OUTAGE_MAX_WAIT_MS', defaultOutageMaxWait, 0, env),
		outageRampStepMs:
			overrides?.outageRampStepMs ?? envInt('HARNESS_MUSE_OUTAGE_RAMP_MS', MUSE_OUTAGE_RAMP_STEP_MS, 1, env),
		...(overrides?.outageWaitStart !== undefined ? { outageWaitStart: overrides.outageWaitStart } : {}),
		...(overrides?.skipFallbackWindow ? { skipFallbackWindow: true } : {}),
		...(overrides?.onStatus ? { onStatus: overrides.onStatus } : {}),
		pollMs: overrides?.pollMs ?? envInt('HARNESS_MUSE_POLL_MS', 250, 1, env),
		slotMaxAgeMs: overrides?.slotMaxAgeMs ?? 540_000
	};
}

export function resolveHydrogenLimiterConfig(
	overrides?: Partial<MuseLimiterConfig>,
	env: Record<string, string | undefined> = process.env
): MuseLimiterConfig {
	return {
		...resolveMuseLimiterConfig(overrides, env),
		stateDir:
			overrides?.stateDir?.trim() ||
			env.HARNESS_HYDROGEN_LIMITER_DIR?.trim() ||
			process.env.HARNESS_HYDROGEN_LIMITER_DIR?.trim() ||
			join(homedir(), '.harness', 'hydrogen-limiter'),
		maxConcurrency:
			overrides?.maxConcurrency ?? envInt('HARNESS_HYDROGEN_MAX_CONCURRENCY', HYDROGEN_MAX_CONCURRENCY, 1, env),
		pollMs: overrides?.pollMs ?? envInt('HARNESS_HYDROGEN_POLL_MS', 100, 1, env)
	};
}
