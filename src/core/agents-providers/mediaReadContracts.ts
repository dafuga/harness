// @harness-uid u_2d2tuzfiwl
import type { ProviderReadLimits } from './mediaReadContracts.types';

export const MEDIA_READ_CONTRACT_VERSION = 1 as const;

export const X_READ_LIMITS: Readonly<ProviderReadLimits> = Object.freeze({
	maxPageSize: 50,
	cacheTtlMs: 5 * 60_000,
	minCooldownMs: 60_000,
	maxConcurrentPerScope: 1
});

export const YOUTUBE_READ_LIMITS: Readonly<ProviderReadLimits> = Object.freeze({
	maxPageSize: 30,
	cacheTtlMs: 10 * 60_000,
	minCooldownMs: 30_000,
	maxConcurrentPerScope: 1
});
