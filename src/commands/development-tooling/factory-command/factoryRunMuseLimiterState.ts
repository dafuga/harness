import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AcquireStepOutcome, BuildSlotPool, MuseLimiterConfig, MuseLimiterState } from './factoryRunMuseLimiter.types';
import { readSystemMemoryPressure } from './factoryRunMuseLimiterConfig';
import { isPidAlive } from './factoryRunMuseLimiterTrace';

const LOCK_STALE_MS = 10_000;

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isLockStale(lockDir: string, now: number): boolean {
	const ownerFile = join(lockDir, 'owner.json');
	try {
		if (existsSync(ownerFile)) {
			const owner = JSON.parse(readFileSync(ownerFile, 'utf8')) as { pid?: number; at?: number };
			if (typeof owner.pid === 'number' && !isPidAlive(owner.pid)) return true;
			if (typeof owner.at === 'number' && now - owner.at > LOCK_STALE_MS) return true;
			return false;
		}
		return now - statSync(lockDir).mtimeMs > LOCK_STALE_MS;
	} catch {
		return false;
	}
}

export async function withLimiterLock<T>(stateDir: string, fn: () => T): Promise<T> {
	mkdirSync(stateDir, { recursive: true });
	const lockDir = join(stateDir, '.lock');
	for (;;) {
		try {
			mkdirSync(lockDir);
			writeFileSync(join(lockDir, 'owner.json'), JSON.stringify({ pid: process.pid, at: Date.now() }));
			break;
		} catch (error) {
			const code = (error as { code?: unknown } | null)?.code;
			if (code !== 'EEXIST') throw error;
			if (isLockStale(lockDir, Date.now())) {
				rmSync(lockDir, { recursive: true, force: true });
				continue;
			}
			await sleep(15);
		}
	}
	try {
		return fn();
	} finally {
		rmSync(lockDir, { recursive: true, force: true });
	}
}

function defaultState(cfg: MuseLimiterConfig, now: number): MuseLimiterState {
	return {
		effectiveLimit: cfg.initialConcurrency, pauseUntil: 0, nextBackoffMs: cfg.initialBackoffMs,
		lastRateLimitAt: 0, lastErrorWaveAt: 0, lastRecoveryAt: now, lastStartAt: 0,
		providerHealth: 'healthy', downSince: 0, nextProbeAt: 0, probeSlotId: null, recoveredAt: 0, slots: []
	};
}

export function readLimiterState(stateDir: string, cfg: MuseLimiterConfig, now = cfg.now?.() ?? Date.now()): MuseLimiterState {
	const file = join(stateDir, 'state.json');
	if (!existsSync(file)) return defaultState(cfg, now);
	try {
		const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<MuseLimiterState>;
		const num = (v: unknown, fb: number) => (typeof v === 'number' ? v : fb);
		return {
			effectiveLimit: num(raw.effectiveLimit, cfg.initialConcurrency),
			pauseUntil: num(raw.pauseUntil, 0), nextBackoffMs: num(raw.nextBackoffMs, cfg.initialBackoffMs),
			lastRateLimitAt: num(raw.lastRateLimitAt, 0), lastErrorWaveAt: num(raw.lastErrorWaveAt, 0),
			lastRecoveryAt: num(raw.lastRecoveryAt, now), lastStartAt: num(raw.lastStartAt, 0),
			providerHealth: raw.providerHealth === 'down' ? 'down' : 'healthy',
			downSince: num(raw.downSince, 0), nextProbeAt: num(raw.nextProbeAt, 0),
			probeSlotId: typeof raw.probeSlotId === 'string' ? raw.probeSlotId : null,
			recoveredAt: num(raw.recoveredAt, 0), slots: Array.isArray(raw.slots) ? raw.slots : []
		};
	} catch {
		return defaultState(cfg, now);
	}
}

export function writeLimiterState(stateDir: string, state: MuseLimiterState): void {
	const tmp = join(stateDir, `state.${process.pid}.${randomUUID().slice(0, 8)}.tmp`);
	writeFileSync(tmp, JSON.stringify(state));
	renameSync(tmp, join(stateDir, 'state.json'));
}

function recoverLimitStep(
	state: MuseLimiterState,
	now: number,
	cfg: MuseLimiterConfig,
	effectiveLimit: number,
	nextBackoffMs: number
): { effectiveLimit: number; nextBackoffMs: number; lastRecoveryAt: number; recoveredAt: number } {
	let lastRecoveryAt = state.lastRecoveryAt || now;
	const recoveredAt = state.recoveredAt;
	if (state.providerHealth !== 'healthy' || effectiveLimit >= cfg.maxConcurrency || now < state.pauseUntil) {
		return { effectiveLimit, nextBackoffMs, lastRecoveryAt, recoveredAt };
	}
	if (state.lastRateLimitAt > 0 && now < state.lastRateLimitAt + cfg.cooldownAfterErrorMs) {
		return { effectiveLimit, nextBackoffMs, lastRecoveryAt, recoveredAt };
	}
	const cooldownEnd = state.lastRateLimitAt > 0 ? state.lastRateLimitAt + cfg.cooldownAfterErrorMs : 0;
	const anchor = Math.max(cooldownEnd, lastRecoveryAt, state.pauseUntil);
	const steps = now >= anchor ? Math.floor((now - anchor) / cfg.rampStepMs) : 0;
	if (steps <= 0) return { effectiveLimit, nextBackoffMs, lastRecoveryAt, recoveredAt };
	const nextLimit = Math.min(cfg.maxConcurrency, effectiveLimit + steps);
	lastRecoveryAt = anchor + steps * cfg.rampStepMs;
	if (nextLimit >= cfg.maxConcurrency) {
		return { effectiveLimit: nextLimit, nextBackoffMs: cfg.initialBackoffMs, lastRecoveryAt, recoveredAt: 0 };
	}
	return { effectiveLimit: nextLimit, nextBackoffMs, lastRecoveryAt, recoveredAt };
}

/** Halve Ember concurrency (floor, min 1) once per error wave; no hard stop, no long pause. */
export function applyThrottleError(
	state: MuseLimiterState,
	now: number,
	cfg: MuseLimiterConfig
): { effectiveLimit: number; halved: boolean } {
	const inSameWave = state.lastErrorWaveAt > 0 && now - state.lastErrorWaveAt < cfg.errorWaveWindowMs;
	if (!inSameWave) {
		state.effectiveLimit = Math.max(1, Math.floor(state.effectiveLimit / 2));
		state.lastErrorWaveAt = now;
	}
	state.lastRateLimitAt = now;
	state.lastRecoveryAt = now;
	state.pauseUntil = 0;
	state.providerHealth = 'healthy';
	state.downSince = 0;
	state.nextProbeAt = 0;
	return { effectiveLimit: state.effectiveLimit, halved: !inSameWave };
}

export function reconcileLimiterState(
	state: MuseLimiterState,
	now: number,
	cfg: MuseLimiterConfig
): MuseLimiterState {
	const liveSlots = state.slots.filter(
		(s) =>
			typeof s.id === 'string' &&
			typeof s.pid === 'number' &&
			typeof s.startedAt === 'number' &&
			typeof s.maxAgeMs === 'number' &&
			now - s.startedAt <= s.maxAgeMs &&
			isPidAlive(s.pid)
	);
	const probeSlotId =
		state.probeSlotId && liveSlots.some((s) => s.id === state.probeSlotId) ? state.probeSlotId : null;
	const clampedLimit = Math.max(1, Math.min(cfg.maxConcurrency, state.effectiveLimit));
	const clampedBackoff = Math.max(cfg.initialBackoffMs, Math.min(cfg.maxBackoffMs, state.nextBackoffMs));
	const recovered = recoverLimitStep(state, now, cfg, clampedLimit, clampedBackoff);
	return { ...state, ...recovered, probeSlotId, slots: liveSlots };
}

export function makeProviderDownTimeoutError(downSince: number, maxWaitMs: number): Error {
	const sinceIso = new Date(downSince).toISOString();
	const secs = Math.max(1, Math.round(maxWaitMs / 1000));
	const err = new Error(
		`Muse provider remained down (waiting for provider since ${sinceIso}; exceeded ${secs}s max wait); no attempt counted, no page fault — run --resume once provider recovers.`
	);
	(err as { code?: string }).code = 'PROVIDER_DOWN';
	return err;
}

function readLastStartAt(stateDir: string): number {
	try {
		const raw = JSON.parse(readFileSync(join(stateDir, 'last-start.json'), 'utf8')) as { at?: unknown };
		return typeof raw.at === 'number' ? raw.at : 0;
	} catch { return 0; }
}

function writeLastStartAt(stateDir: string, at: number): void {
	const tmp = join(stateDir, `last-start.${process.pid}.${randomUUID().slice(0, 8)}.tmp`);
	writeFileSync(tmp, JSON.stringify({ at }));
	renameSync(tmp, join(stateDir, 'last-start.json'));
}

function memoryPressureWaitMs(state: MuseLimiterState, now: number, cfg: MuseLimiterConfig): number {
	const level = (cfg.readMemoryPressure ?? readSystemMemoryPressure)();
	if (level >= cfg.memoryPressureCriticalLevel) return cfg.pollMs;
	const lastStart = Math.max(state.lastStartAt, readLastStartAt(cfg.stateDir));
	if (level >= cfg.memoryPressureWarnLevel && lastStart > 0) {
		const remaining = cfg.memoryPressureWarnSpacingMs - (now - lastStart);
		if (remaining > 0) return Math.min(remaining, cfg.pollMs);
	}
	return 0;
}

function allocateSlot(state: MuseLimiterState, now: number, cfg: MuseLimiterConfig, pool: BuildSlotPool, isBuildStart: boolean, overflowReason?: string): AcquireStepOutcome {
	const slotId = randomUUID();
	state.slots.push({ id: slotId, pid: process.pid, startedAt: now, maxAgeMs: cfg.slotMaxAgeMs, pool });
	if (isBuildStart) {
		state.lastStartAt = now;
		writeLastStartAt(cfg.stateDir, now);
	}
	return { acquired: true, slotId, pool, isProbe: false, ...(overflowReason ? { overflowReason } : {}) };
}

export function tryAcquireUnderLock(
	state: MuseLimiterState, now: number, outageOrigin: number, cfg: MuseLimiterConfig,
	opts?: { pool?: BuildSlotPool; allowHydrogenOverflow?: boolean; isBuildStart?: boolean }
): AcquireStepOutcome {
	const wait = (waitMs: number): AcquireStepOutcome => ({ acquired: false, expired: false, waitingOutage: false, downSince: 0, waitMs });
	const isBuildStart = Boolean(opts?.isBuildStart);
	if (isBuildStart) {
		const pressureWait = memoryPressureWaitMs(state, now, cfg);
		if (pressureWait > 0) return wait(pressureWait);
	}
	if (state.slots.length >= cfg.totalMaxConcurrency) return wait(cfg.pollMs);
	const wantPool: BuildSlotPool = opts?.pool ?? 'ember';
	if (wantPool === 'hydrogen') return allocateSlot(state, now, cfg, 'hydrogen', isBuildStart);
	if (now < state.pauseUntil) return wait(Math.min(state.pauseUntil - now, cfg.pollMs));
	const emberCount = state.slots.filter((s) => (s.pool ?? 'ember') === 'ember').length;
	if (emberCount < state.effectiveLimit) return allocateSlot(state, now, cfg, 'ember', isBuildStart);
	if (opts?.allowHydrogenOverflow) return allocateSlot(state, now, cfg, 'hydrogen', isBuildStart, 'ember-slots-full');
	void outageOrigin;
	return wait(cfg.pollMs);
}
