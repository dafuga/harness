import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const MUSE_MAX_CONCURRENCY = 3;
export const MUSE_BACKOFF_INITIAL_MS = 30_000;
export const MUSE_BACKOFF_MAX_MS = 300_000;
export const MUSE_QUIET_RECOVERY_MS = 600_000;

export interface MuseLimiterConfig {
	stateDir: string;
	maxConcurrency: number;
	initialBackoffMs: number;
	maxBackoffMs: number;
	quietRecoveryMs: number;
	pollMs: number;
	slotMaxAgeMs: number;
}

export interface MuseLimiterSlot {
	id: string;
	pid: number;
	startedAt: number;
	maxAgeMs: number;
}

export interface MuseLimiterState {
	effectiveLimit: number;
	pauseUntil: number;
	nextBackoffMs: number;
	lastRateLimitAt: number;
	lastRecoveryAt: number;
	slots: MuseLimiterSlot[];
}

export interface MuseSlotLease {
	slotId: string;
	waitedMs: number;
	release: () => Promise<void>;
}

const LOCK_STALE_MS = 10_000;

function envPositiveInt(name: string, fallback: number): number {
	const raw = process.env[name]?.trim();
	if (!raw) return fallback;
	const n = Number(raw);
	return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

export function resolveMuseLimiterConfig(overrides?: Partial<MuseLimiterConfig>): MuseLimiterConfig {
	return {
		stateDir:
			overrides?.stateDir?.trim() ||
			process.env.HARNESS_MUSE_LIMITER_DIR?.trim() ||
			join(homedir(), '.harness', 'muse-limiter'),
		maxConcurrency: overrides?.maxConcurrency ?? envPositiveInt('HARNESS_MUSE_MAX_CONCURRENCY', MUSE_MAX_CONCURRENCY),
		initialBackoffMs: overrides?.initialBackoffMs ?? MUSE_BACKOFF_INITIAL_MS,
		maxBackoffMs: overrides?.maxBackoffMs ?? MUSE_BACKOFF_MAX_MS,
		quietRecoveryMs: overrides?.quietRecoveryMs ?? MUSE_QUIET_RECOVERY_MS,
		pollMs: overrides?.pollMs ?? 250,
		slotMaxAgeMs: overrides?.slotMaxAgeMs ?? 540_000
	};
}

export function isPidAlive(pid: number): boolean {
	if (!Number.isSafeInteger(pid) || pid <= 0) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		const code = (error as { code?: unknown } | null)?.code;
		return code === 'EPERM';
	}
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isLockStale(lockDir: string, now: number): boolean {
	const ownerFile = join(lockDir, 'owner.json');
	try {
		if (existsSync(ownerFile)) {
			const owner = JSON.parse(readFileSync(ownerFile, 'utf8')) as { pid?: number; at?: number };
			if (typeof owner.pid === 'number' && !isPidAlive(owner.pid)) return true;
			if (typeof owner.at === 'number' && now - owner.at > LOCK_STALE_MS) return true;
			return false;
		}
		const st = statSync(lockDir);
		return now - st.mtimeMs > LOCK_STALE_MS;
	} catch {
		return false;
	}
}

async function withLimiterLock<T>(stateDir: string, fn: () => T): Promise<T> {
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
		slots: []
	};
}

function readState(stateDir: string, cfg: MuseLimiterConfig): MuseLimiterState {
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
			slots: Array.isArray(raw.slots) ? raw.slots : []
		};
	} catch {
		return defaultState(cfg);
	}
}

function writeState(stateDir: string, state: MuseLimiterState): void {
	const tmp = join(stateDir, `state.${process.pid}.${randomUUID().slice(0, 8)}.tmp`);
	const file = join(stateDir, 'state.json');
	writeFileSync(tmp, JSON.stringify(state));
	renameSync(tmp, file);
}

function reconcileState(state: MuseLimiterState, now: number, cfg: MuseLimiterConfig): MuseLimiterState {
	const liveSlots = state.slots.filter(
		(s) =>
			typeof s.id === 'string' &&
			typeof s.pid === 'number' &&
			typeof s.startedAt === 'number' &&
			typeof s.maxAgeMs === 'number' &&
			now - s.startedAt <= s.maxAgeMs &&
			isPidAlive(s.pid)
	);
	let effectiveLimit = Math.max(1, Math.min(cfg.maxConcurrency, state.effectiveLimit));
	let nextBackoffMs = Math.max(cfg.initialBackoffMs, Math.min(cfg.maxBackoffMs, state.nextBackoffMs));
	let lastRecoveryAt = state.lastRecoveryAt;
	if (effectiveLimit < cfg.maxConcurrency && now >= state.pauseUntil) {
		const quietSince = Math.max(state.lastRateLimitAt, state.lastRecoveryAt, state.pauseUntil);
		const steps = quietSince > 0 ? Math.floor((now - quietSince) / cfg.quietRecoveryMs) : 0;
		if (steps > 0) {
			effectiveLimit = Math.min(cfg.maxConcurrency, effectiveLimit + steps);
			lastRecoveryAt = now;
			if (effectiveLimit >= cfg.maxConcurrency) nextBackoffMs = cfg.initialBackoffMs;
		}
	}
	return {
		effectiveLimit,
		pauseUntil: state.pauseUntil,
		nextBackoffMs,
		lastRateLimitAt: state.lastRateLimitAt,
		lastRecoveryAt,
		slots: liveSlots
	};
}

export async function acquireMuseSlot(overrides?: Partial<MuseLimiterConfig>): Promise<MuseSlotLease> {
	const cfg = resolveMuseLimiterConfig(overrides);
	const waitStart = Date.now();
	for (;;) {
		const outcome = await withLimiterLock(cfg.stateDir, () => {
			const now = Date.now();
			const state = reconcileState(readState(cfg.stateDir, cfg), now, cfg);
			if (now < state.pauseUntil) {
				writeState(cfg.stateDir, state);
				return { acquired: false as const, waitMs: Math.min(state.pauseUntil - now, cfg.pollMs) };
			}
			if (state.slots.length < state.effectiveLimit) {
				const slotId = randomUUID();
				state.slots.push({ id: slotId, pid: process.pid, startedAt: now, maxAgeMs: cfg.slotMaxAgeMs });
				writeState(cfg.stateDir, state);
				return { acquired: true as const, slotId };
			}
			writeState(cfg.stateDir, state);
			return { acquired: false as const, waitMs: cfg.pollMs };
		});
		if (outcome.acquired) {
			let released = false;
			const release = async () => {
				if (released) return;
				released = true;
				await withLimiterLock(cfg.stateDir, () => {
					const state = readState(cfg.stateDir, cfg);
					state.slots = state.slots.filter((s) => s.id !== outcome.slotId);
					writeState(cfg.stateDir, state);
				}).catch(() => undefined);
			};
			return { slotId: outcome.slotId, waitedMs: Date.now() - waitStart, release };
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
		const state = reconcileState(readState(cfg.stateDir, cfg), now, cfg);
		const pauseMs = Math.min(cfg.maxBackoffMs, Math.max(cfg.initialBackoffMs, state.nextBackoffMs));
		state.effectiveLimit = 1;
		state.pauseUntil = Math.max(state.pauseUntil, now + pauseMs);
		state.lastRateLimitAt = now;
		state.lastRecoveryAt = now;
		state.nextBackoffMs = Math.min(cfg.maxBackoffMs, pauseMs * 2);
		writeState(cfg.stateDir, state);
		return { effectiveLimit: state.effectiveLimit, pauseMs, nextBackoffMs: state.nextBackoffMs };
	});
}

export async function inspectMuseLimiter(overrides?: Partial<MuseLimiterConfig>): Promise<MuseLimiterState> {
	const cfg = resolveMuseLimiterConfig(overrides);
	return withLimiterLock(cfg.stateDir, () => reconcileState(readState(cfg.stateDir, cfg), Date.now(), cfg));
}
