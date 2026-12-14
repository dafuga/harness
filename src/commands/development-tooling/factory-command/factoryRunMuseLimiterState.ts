import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
	AcquireStepOutcome,
	MuseLimiterConfig,
	MuseLimiterState
} from './factoryRunMuseLimiter.types';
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

function defaultState(cfg: MuseLimiterConfig): MuseLimiterState {
	return {
		effectiveLimit: cfg.maxConcurrency,
		pauseUntil: 0,
		nextBackoffMs: cfg.initialBackoffMs,
		lastRateLimitAt: 0,
		lastRecoveryAt: 0,
		providerHealth: 'healthy',
		downSince: 0,
		nextProbeAt: 0,
		probeSlotId: null,
		recoveredAt: 0,
		slots: []
	};
}

export function readLimiterState(stateDir: string, cfg: MuseLimiterConfig): MuseLimiterState {
	const file = join(stateDir, 'state.json');
	if (!existsSync(file)) return defaultState(cfg);
	try {
		const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<MuseLimiterState>;
		return {
			effectiveLimit: typeof raw.effectiveLimit === 'number' ? raw.effectiveLimit : cfg.maxConcurrency,
			pauseUntil: typeof raw.pauseUntil === 'number' ? raw.pauseUntil : 0,
			nextBackoffMs: typeof raw.nextBackoffMs === 'number' ? raw.nextBackoffMs : cfg.initialBackoffMs,
			lastRateLimitAt: typeof raw.lastRateLimitAt === 'number' ? raw.lastRateLimitAt : 0,
			lastRecoveryAt: typeof raw.lastRecoveryAt === 'number' ? raw.lastRecoveryAt : 0,
			providerHealth: raw.providerHealth === 'down' ? 'down' : 'healthy',
			downSince: typeof raw.downSince === 'number' ? raw.downSince : 0,
			nextProbeAt: typeof raw.nextProbeAt === 'number' ? raw.nextProbeAt : 0,
			probeSlotId: typeof raw.probeSlotId === 'string' ? raw.probeSlotId : null,
			recoveredAt: typeof raw.recoveredAt === 'number' ? raw.recoveredAt : 0,
			slots: Array.isArray(raw.slots) ? raw.slots : []
		};
	} catch {
		return defaultState(cfg);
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
	let lastRecoveryAt = state.lastRecoveryAt;
	let recoveredAt = state.recoveredAt;
	if (state.providerHealth !== 'healthy' || effectiveLimit >= cfg.maxConcurrency || now < state.pauseUntil) {
		return { effectiveLimit, nextBackoffMs, lastRecoveryAt, recoveredAt };
	}
	const stepMs = recoveredAt > 0 ? cfg.outageRampStepMs : cfg.quietRecoveryMs;
	const quietSince =
		recoveredAt > 0
			? Math.max(recoveredAt, state.lastRecoveryAt)
			: Math.max(state.lastRateLimitAt, state.lastRecoveryAt, state.pauseUntil);
	const steps = quietSince > 0 ? Math.floor((now - quietSince) / stepMs) : 0;
	if (steps <= 0) return { effectiveLimit, nextBackoffMs, lastRecoveryAt, recoveredAt };
	const nextLimit = Math.min(cfg.maxConcurrency, effectiveLimit + steps);
	lastRecoveryAt = now;
	if (nextLimit >= cfg.maxConcurrency) {
		return { effectiveLimit: nextLimit, nextBackoffMs: cfg.initialBackoffMs, lastRecoveryAt, recoveredAt: 0 };
	}
	return { effectiveLimit: nextLimit, nextBackoffMs, lastRecoveryAt, recoveredAt };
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
	return {
		...state,
		...recovered,
		probeSlotId,
		slots: liveSlots
	};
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

export function tryAcquireUnderLock(
	state: MuseLimiterState,
	now: number,
	outageOrigin: number,
	cfg: MuseLimiterConfig
): AcquireStepOutcome {
	if (state.providerHealth === 'down') {
		const downSince = state.downSince || outageOrigin;
		if (cfg.outageMaxWaitMs <= 0 || now - outageOrigin >= cfg.outageMaxWaitMs) {
			return { acquired: false, expired: true, downSince };
		}
		if (state.slots.length === 0 && !state.probeSlotId && now >= state.nextProbeAt) {
			const slotId = randomUUID();
			state.slots.push({ id: slotId, pid: process.pid, startedAt: now, maxAgeMs: cfg.slotMaxAgeMs });
			state.probeSlotId = slotId;
			return { acquired: true, slotId, isProbe: true };
		}
		const waitMs =
			state.probeSlotId || state.slots.length > 0
				? cfg.pollMs
				: Math.min(Math.max(10, state.nextProbeAt - now), cfg.pollMs);
		return { acquired: false, expired: false, waitingOutage: true, downSince, waitMs };
	}
	if (now < state.pauseUntil) {
		return { acquired: false, expired: false, waitingOutage: false, downSince: 0, waitMs: Math.min(state.pauseUntil - now, cfg.pollMs) };
	}
	if (state.slots.length < state.effectiveLimit) {
		const slotId = randomUUID();
		state.slots.push({ id: slotId, pid: process.pid, startedAt: now, maxAgeMs: cfg.slotMaxAgeMs });
		return { acquired: true, slotId, isProbe: false };
	}
	return { acquired: false, expired: false, waitingOutage: false, downSince: 0, waitMs: cfg.pollMs };
}
