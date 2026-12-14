import { AsyncLocalStorage } from 'node:async_hooks';
import type { MuseLimiterConfig, MuseLimiterState, MuseSlotLease } from './factoryRunMuseLimiter.types';
import { resolveHydrogenLimiterConfig, resolveMuseLimiterConfig } from './factoryRunMuseLimiterConfig';
import {
	makeProviderDownTimeoutError,
	readLimiterState,
	reconcileLimiterState,
	sleep,
	tryAcquireUnderLock,
	withLimiterLock,
	writeLimiterState
} from './factoryRunMuseLimiterState';

export type {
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
	MUSE_MAX_CONCURRENCY,
	MUSE_OUTAGE_FALLBACK_WAIT_MS,
	MUSE_OUTAGE_MAX_WAIT_MS,
	MUSE_OUTAGE_PROBE_INTERVAL_MS,
	MUSE_OUTAGE_RAMP_STEP_MS,
	MUSE_QUIET_RECOVERY_MS,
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

/** Run a Hydrogen build/call under the Mac-wide max-3 concurrency cap (re-entrant within one build). */
export async function withHydrogenSlot<T>(
	overrides: Partial<MuseLimiterConfig> | undefined,
	fn: () => Promise<T>,
	env?: Record<string, string | undefined>
): Promise<T> {
	if (hydrogenSlotScope.getStore()) return fn();
	const lease = await acquireMuseSlot(resolveHydrogenLimiterConfig(overrides, env));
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
			const state = readLimiterState(cfg.stateDir, cfg);
			state.slots = state.slots.filter((s) => s.id !== slotId);
			if (state.probeSlotId === slotId) state.probeSlotId = null;
			writeLimiterState(cfg.stateDir, state);
		}).catch(() => undefined);
	};
}

export async function acquireMuseSlot(overrides?: Partial<MuseLimiterConfig>): Promise<MuseSlotLease> {
	const heldSlotId = museSlotScope.getStore();
	if (heldSlotId) {
		return { slotId: heldSlotId, waitedMs: 0, isProbe: true, release: async () => undefined };
	}
	const cfg = resolveMuseLimiterConfig(overrides);
	const waitStart = Date.now();
	const outageOrigin = cfg.outageWaitStart ?? waitStart;
	const emitStatus = cfg.onStatus ?? ((line: string) => process.stderr.write(`${line}\n`));
	let lastStatusAt = 0;
	for (;;) {
		const outcome = await withLimiterLock(cfg.stateDir, () => {
			const now = Date.now();
			const state = reconcileLimiterState(readLimiterState(cfg.stateDir, cfg), now, cfg);
			const step = tryAcquireUnderLock(state, now, outageOrigin, cfg);
			writeLimiterState(cfg.stateDir, state);
			return step;
		});
		if (outcome.acquired) {
			return {
				slotId: outcome.slotId,
				waitedMs: Date.now() - waitStart,
				isProbe: outcome.isProbe,
				release: createReleaseHandle(cfg, outcome.slotId)
			};
		}
		if (outcome.expired) throw makeProviderDownTimeoutError(outcome.downSince, cfg.outageMaxWaitMs);
		if (outcome.waitingOutage) {
			const now = Date.now();
			if (lastStatusAt === 0 || now - lastStatusAt >= Math.max(cfg.outageProbeIntervalMs, 1000)) {
				emitStatus(`waiting for provider since ${new Date(outcome.downSince).toISOString()}`);
				lastStatusAt = now;
			}
		}
		await sleep(Math.max(10, outcome.waitMs));
	}
}

export async function recordMuseRateLimit(
	overrides?: Partial<MuseLimiterConfig>
): Promise<{ effectiveLimit: number; pauseMs: number; nextBackoffMs: number }> {
	const cfg = resolveMuseLimiterConfig(overrides);
	return withLimiterLock(cfg.stateDir, () => {
		const now = Date.now();
		const state = reconcileLimiterState(readLimiterState(cfg.stateDir, cfg), now, cfg);
		const pauseMs = Math.min(cfg.maxBackoffMs, Math.max(cfg.initialBackoffMs, state.nextBackoffMs));
		state.effectiveLimit = 1;
		state.pauseUntil = Math.max(state.pauseUntil, now + pauseMs);
		state.lastRateLimitAt = now;
		state.lastRecoveryAt = now;
		state.nextBackoffMs = Math.min(cfg.maxBackoffMs, pauseMs * 2);
		writeLimiterState(cfg.stateDir, state);
		return { effectiveLimit: state.effectiveLimit, pauseMs, nextBackoffMs: state.nextBackoffMs };
	});
}

export async function recordMuseProviderDown(
	overrides?: Partial<MuseLimiterConfig>
): Promise<{ downSince: number; nextProbeAt: number; probeIntervalMs: number }> {
	const cfg = resolveMuseLimiterConfig(overrides);
	return withLimiterLock(cfg.stateDir, () => {
		const now = Date.now();
		const state = reconcileLimiterState(readLimiterState(cfg.stateDir, cfg), now, cfg);
		state.providerHealth = 'down';
		state.downSince = state.downSince > 0 ? state.downSince : now;
		state.effectiveLimit = 1;
		state.probeSlotId = null;
		state.nextProbeAt = now + cfg.outageProbeIntervalMs;
		state.pauseUntil = Math.max(state.pauseUntil, state.nextProbeAt);
		state.recoveredAt = 0;
		writeLimiterState(cfg.stateDir, state);
		return { downSince: state.downSince, nextProbeAt: state.nextProbeAt, probeIntervalMs: cfg.outageProbeIntervalMs };
	});
}

export async function recordMuseProviderHealthy(
	overrides?: Partial<MuseLimiterConfig>
): Promise<{ recovered: boolean; effectiveLimit: number }> {
	const cfg = resolveMuseLimiterConfig(overrides);
	return withLimiterLock(cfg.stateDir, () => {
		const now = Date.now();
		const state = reconcileLimiterState(readLimiterState(cfg.stateDir, cfg), now, cfg);
		if (state.providerHealth !== 'down' && !state.probeSlotId) {
			return { recovered: false, effectiveLimit: state.effectiveLimit };
		}
		state.providerHealth = 'healthy';
		state.downSince = 0;
		state.nextProbeAt = 0;
		state.probeSlotId = null;
		state.pauseUntil = 0;
		state.effectiveLimit = 1;
		state.recoveredAt = now;
		state.lastRecoveryAt = now;
		state.nextBackoffMs = cfg.initialBackoffMs;
		writeLimiterState(cfg.stateDir, state);
		return { recovered: true, effectiveLimit: state.effectiveLimit };
	});
}

export async function inspectMuseLimiter(overrides?: Partial<MuseLimiterConfig>): Promise<MuseLimiterState> {
	const cfg = resolveMuseLimiterConfig(overrides);
	return withLimiterLock(cfg.stateDir, () =>
		reconcileLimiterState(readLimiterState(cfg.stateDir, cfg), Date.now(), cfg)
	);
}
