/**
 * Shared build-concurrency and memory-pressure configuration for Factory builds.
 * Held at totalMaxConcurrency=4 during primary-Mac tracker repair; raise to
 * emberMaxConcurrency=6 / totalMaxConcurrency=10 once the coordinator lifts the hold.
 */
export const factoryBuildConcurrencyConfig = {
	emberStartConcurrency: 3,
	emberMaxConcurrency: 4,
	totalMaxConcurrency: 4,
	rampStepMs: 3 * 60 * 1000,
	cooldownAfterErrorMs: 5 * 60 * 1000,
	errorWaveWindowMs: 15_000,
	memoryPressureCriticalLevel: 4,
	memoryPressureWarnLevel: 2,
	memoryPressureWarnSpacingMs: 60_000,
	pollMs: 250,
	slotMaxAgeMs: 540_000,
	geminiWeeklyStopPercent: 87
} as const;

export type FactoryBuildConcurrencyConfig = typeof factoryBuildConcurrencyConfig;
