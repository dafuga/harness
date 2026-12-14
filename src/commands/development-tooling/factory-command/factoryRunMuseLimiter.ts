import { AsyncLocalStorage } from 'node:async_hooks';
import type { BuildSlotPool, MuseLimiterConfig, MuseLimiterState, MuseSlotLease } from './factoryRunMuseLimiter.types';
import { resolveHydrogenLimiterConfig, resolveMuseLimiterConfig } from './factoryRunMuseLimiterConfig';
import {
	applyThrottleError,
	makeProviderDownTimeoutError,
	readLimiterState,
	reconcileLimiterState,
	sleep,
	tryAcquireUnderLock,
	withLimiterLock,
	writeLimiterState
} from './factoryRunMuseLimiterState';
import { checkFreshGeminiQuota } from './factoryRunQuota';

export type {
	BuildSlotPool,
	MuseLimiterConfig,
	MuseLimiterSlot,
	MuseLimiterState,
	MuseSlotLease,
	MuseTraceStatusEvent
} from './factoryRunMuseLimiter.types';
export {
	HYDROGEN_MAX_CONCURRENCY,
	MUSE_BACKOFF_INITIAL_MS,
	MUSE_BACKOFF_MAX_MS,
	MUSE_ERROR_COOLDOWN_MS,
	MUSE_ERROR_WAVE_WINDOW_MS,
	MUSE_MAX_CONCURRENCY,
	MUSE_OUTAGE_FALLBACK_WAIT_MS,
	MUSE_OUTAGE_MAX_WAIT_MS,
	MUSE_OUTAGE_PROBE_INTERVAL_MS,
	MUSE_OUTAGE_RAMP_STEP_MS,
	MUSE_QUIET_RECOVERY_MS,
	MUSE_RAMP_STEP_MS,
	MUSE_START_CONCURRENCY,
	TOTAL_MAX_CONCURRENCY,
	readSystemMemoryPressure,
	resolveHydrogenLimiterConfig,
	resolveMuseLimiterConfig
} from './factoryRunMuseLimiterConfig';
export { classifyMuseTraceEvents, isPidAlive, readMuseTraceStatusSince } from './factoryRunMuseLimiterTrace';

const hydrogenSlotScope = new AsyncLocalStorage<boolean>();
const museSlotScope = new AsyncLocalStorage<string>();

export function isInsideHeldMuseSlot(): boolean {
	return Boolean(museSlotScope.getStore());
}

export function withHeldMuseSlot<T>(slotId: string, fn: () => Promise<T>): Promise<T> {
	return museSlotScope.run(slotId, fn);
}

/** Run a Hydrogen build/call under the shared total concurrency cap (old separate cap of 3 removed). */
export async function withHydrogenSlot<T>(
	overrides: Partial<MuseLimiterConfig> | undefined,
	fn: () => Promise<T>,
	env?: Record<string, string | undefined>
): Promise<T> {
	if (hydrogenSlotScope.getStore()) return fn();
	const cfg = resolveHydrogenLimiterConfig(overrides, env);
	const lease = await acquirePoolSlot(cfg, { pool: 'hydrogen' });
	try {
		return await hydrogenSlotScope.run(true, fn);
	} finally {
		await lease.release();
	}
}

function createReleaseHandle(cfg: MuseLimiterConfig, slotId: string): () => Promise<void> {
	let released = false;
	return async () => {
		if (released) return;
		released = true;
		await withLimiterLock(cfg.stateDir, () => {
			const now = cfg.now?.() ?? Date.now();
			const state = readLimiterState(cfg.stateDir, cfg, now);
			state.slots = state.slots.filter((s) => s.id !== slotId);
			if (state.probeSlotId === slotId) state.probeSlotId = null;
			writeLimiterState(cfg.stateDir, state);
		}).catch(() => undefined);
	};
}

export interface AcquireBuildSlotOptions {
	pool?: BuildSlotPool;
	allowHydrogenOverflow?: boolean;
	/** Apply memory-pressure brake (level 2 spacing / level 4 stop) only when starting a new build. */
	isBuildStart?: boolean;
	geminiQuotaCheck?: () => Promise<{ allowed: boolean; reason: string }>;
	env?: Record<string, string | undefined>;
}

async function acquirePoolSlot(cfg: MuseLimiterConfig, opts?: AcquireBuildSlotOptions): Promise<MuseSlotLease> {
	const clock = cfg.now ?? (() => Date.now());
	const waitStart = clock();
	const outageOrigin = cfg.outageWaitStart ?? waitStart;
	const emitStatus = cfg.onStatus ?? ((line: string) => process.stderr.write(`${line}\n`));
	let lastStatusAt = 0;
	for (;;) {
		let canOverflow = false;
		if (opts?.allowHydrogenOverflow) {
			const quota = opts.geminiQuotaCheck ? await opts.geminiQuotaCheck() : await checkFreshGeminiQuota({ env: opts.env });
			canOverflow = quota.allowed;
		}
		const outcome = await withLimiterLock(cfg.stateDir, () => {
			const now = clock();
			const state = reconcileLimiterState(readLimiterState(cfg.stateDir, cfg, now), now, cfg);
			const step = tryAcquireUnderLock(state, now, outageOrigin, cfg, {
				pool: opts?.pool ?? 'ember',
				allowHydrogenOverflow: canOverflow,
				isBuildStart: opts?.isBuildStart
			});
			writeLimiterState(cfg.stateDir, state);
			return step;
		});
		if (outcome.acquired) {
			return {
				slotId: outcome.slotId,
				pool: outcome.pool,
				...(outcome.overflowReason ? { overflowReason: outcome.overflowReason } : {}),
				waitedMs: Math.max(0, clock() - waitStart),
				isProbe: outcome.isProbe,
				release: createReleaseHandle(cfg, outcome.slotId)
			};
		}
		if (outcome.expired) throw makeProviderDownTimeoutError(outcome.downSince, cfg.outageMaxWaitMs);
		if (outcome.waitingOutage) {
			const now = clock();
			if (lastStatusAt === 0 || now - lastStatusAt >= Math.max(cfg.outageProbeIntervalMs, 1000)) {
				emitStatus(`waiting for provider since ${new Date(outcome.downSince).toISOString()}`);
				lastStatusAt = now;
			}
		}
		await sleep(Math.max(10, outcome.waitMs));
	}
}

export async function acquireMuseSlot(
	overrides?: Partial<MuseLimiterConfig>,
	opts?: AcquireBuildSlotOptions
): Promise<MuseSlotLease> {
	const heldSlotId = museSlotScope.getStore();
	if (heldSlotId) {
		return { slotId: heldSlotId, pool: 'ember', waitedMs: 0, isProbe: true, release: async () => undefined };
	}
	return acquirePoolSlot(resolveMuseLimiterConfig(overrides, opts?.env), opts);
}

/** Record an Ember 429 or 503 error: halve concurrency once per wave (min 1), no hard stop/long pause. */
export async function recordMuseRateLimit(
	overrides?: Partial<MuseLimiterConfig>
): Promise<{ effectiveLimit: number; pauseMs: number; nextBackoffMs: number; halved: boolean }> {
	const cfg = resolveMuseLimiterConfig(overrides);
	return withLimiterLock(cfg.stateDir, () => {
		const now = cfg.now?.() ?? Date.now();
		const state = reconcileLimiterState(readLimiterState(cfg.stateDir, cfg, now), now, cfg);
		const { effectiveLimit, halved } = applyThrottleError(state, now, cfg);
		writeLimiterState(cfg.stateDir, state);
		return { effectiveLimit, pauseMs: 0, nextBackoffMs: state.nextBackoffMs, halved };
	});
}

/** Record an Ember 503/5xx error: same wave-halving rule as 429 (no hard stop, no long pause). */
export async function recordMuseProviderDown(
	overrides?: Partial<MuseLimiterConfig>
): Promise<{ downSince: number; nextProbeAt: number; probeIntervalMs: number; effectiveLimit: number; halved: boolean }> {
	const cfg = resolveMuseLimiterConfig(overrides);
	return withLimiterLock(cfg.stateDir, () => {
		const now = cfg.now?.() ?? Date.now();
		const state = reconcileLimiterState(readLimiterState(cfg.stateDir, cfg, now), now, cfg);
		const { effectiveLimit, halved } = applyThrottleError(state, now, cfg);
		writeLimiterState(cfg.stateDir, state);
		return { downSince: 0, nextProbeAt: 0, probeIntervalMs: 0, effectiveLimit, halved };
	});
}

export async function recordMuseProviderHealthy(
	overrides?: Partial<MuseLimiterConfig>
): Promise<{ recovered: boolean; effectiveLimit: number }> {
	const cfg = resolveMuseLimiterConfig(overrides);
	return withLimiterLock(cfg.stateDir, () => {
		const now = cfg.now?.() ?? Date.now();
		const state = reconcileLimiterState(readLimiterState(cfg.stateDir, cfg, now), now, cfg);
		writeLimiterState(cfg.stateDir, state);
		return { recovered: false, effectiveLimit: state.effectiveLimit };
	});
}

export async function inspectMuseLimiter(overrides?: Partial<MuseLimiterConfig>): Promise<MuseLimiterState> {
	const cfg = resolveMuseLimiterConfig(overrides);
	return withLimiterLock(cfg.stateDir, () => {
		const now = cfg.now?.() ?? Date.now();
		return reconcileLimiterState(readLimiterState(cfg.stateDir, cfg, now), now, cfg);
	});
}
