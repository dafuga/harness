import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { factoryBuildConcurrencyConfig } from '../../../configs/agents-providers/factoryBuildConcurrencyConfig';
import type { MuseLimiterConfig } from './factoryRunMuseLimiter.types';

export const MUSE_START_CONCURRENCY = factoryBuildConcurrencyConfig.emberStartConcurrency;
export const MUSE_MAX_CONCURRENCY = factoryBuildConcurrencyConfig.emberMaxConcurrency;
export const TOTAL_MAX_CONCURRENCY = factoryBuildConcurrencyConfig.totalMaxConcurrency;
export const HYDROGEN_MAX_CONCURRENCY = factoryBuildConcurrencyConfig.totalMaxConcurrency;
export const MUSE_RAMP_STEP_MS = factoryBuildConcurrencyConfig.rampStepMs;
export const MUSE_ERROR_COOLDOWN_MS = factoryBuildConcurrencyConfig.cooldownAfterErrorMs;
export const MUSE_ERROR_WAVE_WINDOW_MS = factoryBuildConcurrencyConfig.errorWaveWindowMs;
export const MUSE_BACKOFF_INITIAL_MS = 30_000;
export const MUSE_BACKOFF_MAX_MS = 300_000;
export const MUSE_QUIET_RECOVERY_MS = factoryBuildConcurrencyConfig.rampStepMs;
export const MUSE_OUTAGE_PROBE_INTERVAL_MS = 150_000;
export const MUSE_OUTAGE_FALLBACK_WAIT_MS = 5 * 60 * 1000;
export const MUSE_OUTAGE_MAX_WAIT_MS = 6 * 60 * 60 * 1000;
export const MUSE_OUTAGE_RAMP_STEP_MS = factoryBuildConcurrencyConfig.rampStepMs;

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

/** Read macOS kern.memorystatus_vm_pressure_level (0=normal, 2=warn, 4=critical). Non-darwin returns 0. */
export function readSystemMemoryPressure(): number {
	if (process.platform !== 'darwin') return 0;
	try {
		const raw = execFileSync('sysctl', ['-n', 'kern.memorystatus_vm_pressure_level'], {
			encoding: 'utf8',
			timeout: 1_000,
			stdio: ['ignore', 'pipe', 'ignore']
		}).trim();
		const n = Number(raw);
		return Number.isFinite(n) && n >= 0 ? n : 0;
	} catch {
		return 0;
	}
}

export function resolveMuseLimiterConfig(
	overrides?: Partial<MuseLimiterConfig>,
	env: Record<string, string | undefined> = process.env
): MuseLimiterConfig {
	const inVitest = (env.VITEST ?? process.env.VITEST) === 'true';
	const defaultFallbackWait = inVitest ? 0 : MUSE_OUTAGE_FALLBACK_WAIT_MS;
	const defaultOutageMaxWait = inVitest ? 0 : MUSE_OUTAGE_MAX_WAIT_MS;
	const maxConcurrency =
		overrides?.maxConcurrency ?? envInt('HARNESS_MUSE_MAX_CONCURRENCY', MUSE_MAX_CONCURRENCY, 1, env);
	const initialConcurrency = Math.min(
		maxConcurrency,
		overrides?.initialConcurrency ?? envInt('HARNESS_MUSE_START_CONCURRENCY', MUSE_START_CONCURRENCY, 1, env)
	);
	const totalMaxConcurrency = Math.max(
		maxConcurrency,
		overrides?.totalMaxConcurrency ?? envInt('HARNESS_TOTAL_MAX_CONCURRENCY', TOTAL_MAX_CONCURRENCY, 1, env)
	);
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
		initialConcurrency,
		maxConcurrency,
		totalMaxConcurrency,
		initialBackoffMs: overrides?.initialBackoffMs ?? MUSE_BACKOFF_INITIAL_MS,
		maxBackoffMs: overrides?.maxBackoffMs ?? MUSE_BACKOFF_MAX_MS,
		quietRecoveryMs: overrides?.quietRecoveryMs ?? MUSE_QUIET_RECOVERY_MS,
		rampStepMs: overrides?.rampStepMs ?? envInt('HARNESS_MUSE_RAMP_STEP_MS', MUSE_RAMP_STEP_MS, 1, env),
		cooldownAfterErrorMs:
			overrides?.cooldownAfterErrorMs ?? envInt('HARNESS_MUSE_ERROR_COOLDOWN_MS', MUSE_ERROR_COOLDOWN_MS, 0, env),
		errorWaveWindowMs:
			overrides?.errorWaveWindowMs ?? envInt('HARNESS_MUSE_ERROR_WAVE_MS', MUSE_ERROR_WAVE_WINDOW_MS, 0, env),
		memoryPressureCriticalLevel:
			overrides?.memoryPressureCriticalLevel ?? factoryBuildConcurrencyConfig.memoryPressureCriticalLevel,
		memoryPressureWarnLevel:
			overrides?.memoryPressureWarnLevel ?? factoryBuildConcurrencyConfig.memoryPressureWarnLevel,
		memoryPressureWarnSpacingMs:
			overrides?.memoryPressureWarnSpacingMs ?? factoryBuildConcurrencyConfig.memoryPressureWarnSpacingMs,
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
		...(overrides?.now ? { now: overrides.now } : {}),
		...(overrides?.readMemoryPressure
			? { readMemoryPressure: overrides.readMemoryPressure }
			: inVitest
				? { readMemoryPressure: () => 0 }
				: {}),
		pollMs: overrides?.pollMs ?? envInt('HARNESS_MUSE_POLL_MS', factoryBuildConcurrencyConfig.pollMs, 1, env),
		slotMaxAgeMs: overrides?.slotMaxAgeMs ?? factoryBuildConcurrencyConfig.slotMaxAgeMs
	};
}

/** Hydrogen shares the same stateDir and total concurrency cap (old separate limit of 3 removed). */
export function resolveHydrogenLimiterConfig(
	overrides?: Partial<MuseLimiterConfig>,
	env: Record<string, string | undefined> = process.env
): MuseLimiterConfig {
	const base = resolveMuseLimiterConfig(overrides, env);
	return {
		...base,
		maxConcurrency: overrides?.maxConcurrency ?? base.totalMaxConcurrency,
		pollMs: overrides?.pollMs ?? envInt('HARNESS_HYDROGEN_POLL_MS', 100, 1, env)
	};
}
