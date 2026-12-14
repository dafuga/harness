import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const MUSE_MAX_CONCURRENCY = 3;
export const HYDROGEN_MAX_CONCURRENCY = 3;
export const MUSE_BACKOFF_INITIAL_MS = 30_000;
export const MUSE_BACKOFF_MAX_MS = 300_000;
export const MUSE_QUIET_RECOVERY_MS = 600_000;
export const MUSE_OUTAGE_PROBE_INTERVAL_MS = 150_000;
export const MUSE_OUTAGE_FALLBACK_WAIT_MS = 5 * 60 * 1000;
export const MUSE_OUTAGE_MAX_WAIT_MS = 6 * 60 * 60 * 1000;
export const MUSE_OUTAGE_RAMP_STEP_MS = 180_000;

export interface MuseLimiterConfig {
	stateDir: string;
	traceDir: string;
	maxConcurrency: number;
	initialBackoffMs: number;
	maxBackoffMs: number;
	quietRecoveryMs: number;
	outageProbeIntervalMs: number;
	outageFallbackWaitMs: number;
	outageMaxWaitMs: number;
	outageRampStepMs: number;
	outageWaitStart?: number;
	skipFallbackWindow?: boolean;
	onStatus?: (line: string) => void;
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
	providerHealth: 'healthy' | 'down';
	downSince: number;
	nextProbeAt: number;
	probeSlotId: string | null;
	recoveredAt: number;
	slots: MuseLimiterSlot[];
}

export interface MuseSlotLease {
	slotId: string;
	waitedMs: number;
	isProbe?: boolean;
	release: () => Promise<void>;
}

const LOCK_STALE_MS = 10_000;
const hydrogenSlotScope = new AsyncLocalStorage<boolean>();
const museSlotScope = new AsyncLocalStorage<string>();

export function isInsideHeldMuseSlot(): boolean {
	return Boolean(museSlotScope.getStore());
}

export function withHeldMuseSlot<T>(slotId: string, fn: () => Promise<T>): Promise<T> {
	return museSlotScope.run(slotId, fn);
}

function envPositiveInt(
	name: string,
	fallback: number,
	env: Record<string, string | undefined> = process.env
): number {
	const raw = (env[name] ?? process.env[name])?.trim();
	if (!raw) return fallback;
	const n = Number(raw);
	return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

function envNonNegativeInt(
	name: string,
	fallback: number,
	env: Record<string, string | undefined> = process.env
): number {
	const raw = (env[name] ?? process.env[name])?.trim();
	if (!raw) return fallback;
	const n = Number(raw);
	return Number.isSafeInteger(n) && n >= 0 ? n : fallback;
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
		maxConcurrency:
			overrides?.maxConcurrency ??
			envPositiveInt('HARNESS_MUSE_MAX_CONCURRENCY', MUSE_MAX_CONCURRENCY, env),
		initialBackoffMs: overrides?.initialBackoffMs ?? MUSE_BACKOFF_INITIAL_MS,
		maxBackoffMs: overrides?.maxBackoffMs ?? MUSE_BACKOFF_MAX_MS,
		quietRecoveryMs: overrides?.quietRecoveryMs ?? MUSE_QUIET_RECOVERY_MS,
		outageProbeIntervalMs:
			overrides?.outageProbeIntervalMs ??
			envPositiveInt('HARNESS_MUSE_OUTAGE_PROBE_MS', MUSE_OUTAGE_PROBE_INTERVAL_MS, env),
		outageFallbackWaitMs:
			overrides?.outageFallbackWaitMs ??
			envNonNegativeInt('HARNESS_MUSE_OUTAGE_FALLBACK_WAIT_MS', defaultFallbackWait, env),
		outageMaxWaitMs:
			overrides?.outageMaxWaitMs ??
			envNonNegativeInt('HARNESS_MUSE_OUTAGE_MAX_WAIT_MS', defaultOutageMaxWait, env),
		outageRampStepMs:
			overrides?.outageRampStepMs ??
			envPositiveInt('HARNESS_MUSE_OUTAGE_RAMP_MS', MUSE_OUTAGE_RAMP_STEP_MS, env),
		...(overrides?.outageWaitStart !== undefined ? { outageWaitStart: overrides.outageWaitStart } : {}),
		...(overrides?.skipFallbackWindow ? { skipFallbackWindow: true } : {}),
		...(overrides?.onStatus ? { onStatus: overrides.onStatus } : {}),
		pollMs: overrides?.pollMs ?? envPositiveInt('HARNESS_MUSE_POLL_MS', 250, env),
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
			overrides?.maxConcurrency ??
			envPositiveInt('HARNESS_HYDROGEN_MAX_CONCURRENCY', HYDROGEN_MAX_CONCURRENCY, env),
		pollMs: overrides?.pollMs ?? envPositiveInt('HARNESS_HYDROGEN_POLL_MS', 100, env)
	};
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

export interface MuseTraceStatusEvent {
	tsMs: number;
	status: number;
	reason?: string;
}

const TRACE_TS_RE = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/;
const TRACE_STATUS_RE = /\bhttp_status[=:]\s*(\d{3})\b/;
const TRACE_REASON_RE = /\breason[=:]\s*"?([a-zA-Z0-9_.-]+)"?/;

/** Classify parsed provider_request.lifecycle status events since a call began. */
export function classifyMuseTraceEvents(
	events: readonly MuseTraceStatusEvent[],
	sinceMs: number
): { has429: boolean; has5xx: boolean } {
	let has429 = false;
	let has5xx = false;
	const cutoff = sinceMs - 1000;
	for (const ev of events) {
		if (ev.tsMs < cutoff) continue;
		if (ev.status === 429 || ev.reason === 'rate_limited') has429 = true;
		else if (ev.status >= 500 && ev.status < 600) has5xx = true;
	}
	return { has429, has5xx };
}

/** Read ONLY http_status, reason, and timestamp from Muse bootstrap cli-*.log files written since sinceMs. Never prints or returns log content. */
export function readMuseTraceStatusSince(
	sinceMs: number,
	traceDir?: string
): { has429: boolean; has5xx: boolean } {
	const dir =
		traceDir?.trim() ||
		process.env.HARNESS_MUSE_TRACE_DIR?.trim() ||
		join(homedir(), '.local', 'share', 'muse', 'local-tracing', 'bootstrap');
	if (!existsSync(dir)) return { has429: false, has5xx: false };
	const cutoff = sinceMs - 1000;
	const events: MuseTraceStatusEvent[] = [];
	try {
		for (const name of readdirSync(dir)) {
			if (!/^cli-.*\.log$/.test(name)) continue;
			const full = join(dir, name);
			let mtimeMs = 0;
			try {
				mtimeMs = statSync(full).mtimeMs;
			} catch {
				continue;
			}
			if (mtimeMs < cutoff) continue;
			let content: string;
			try {
				content = readFileSync(full, 'utf8');
			} catch {
				continue;
			}
			for (const line of content.split('\n')) {
				if (!line.includes('provider_request.lifecycle')) continue;
				const statusMatch = TRACE_STATUS_RE.exec(line);
				if (!statusMatch) continue;
				const tsMatch = TRACE_TS_RE.exec(line);
				const tsMs = tsMatch ? Date.parse(tsMatch[0]) : mtimeMs;
				if (!Number.isFinite(tsMs) || tsMs < cutoff) continue;
				const reasonMatch = TRACE_REASON_RE.exec(line);
				events.push({
					tsMs,
					status: Number(statusMatch[1]),
					...(reasonMatch?.[1] ? { reason: reasonMatch[1] } : {})
				});
			}
		}
	} catch {
		return { has429: false, has5xx: false };
	}
	return classifyMuseTraceEvents(events, sinceMs);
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
		providerHealth: 'healthy',
		downSince: 0,
		nextProbeAt: 0,
		probeSlotId: null,
		recoveredAt: 0,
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
	const probeSlotId =
		state.probeSlotId && liveSlots.some((s) => s.id === state.probeSlotId) ? state.probeSlotId : null;
	let effectiveLimit = Math.max(1, Math.min(cfg.maxConcurrency, state.effectiveLimit));
	let nextBackoffMs = Math.max(cfg.initialBackoffMs, Math.min(cfg.maxBackoffMs, state.nextBackoffMs));
	let lastRecoveryAt = state.lastRecoveryAt;
	let recoveredAt = state.recoveredAt;
	if (state.providerHealth === 'healthy' && effectiveLimit < cfg.maxConcurrency && now >= state.pauseUntil) {
		const stepMs = recoveredAt > 0 ? cfg.outageRampStepMs : cfg.quietRecoveryMs;
		const quietSince =
			recoveredAt > 0
				? Math.max(recoveredAt, state.lastRecoveryAt)
				: Math.max(state.lastRateLimitAt, state.lastRecoveryAt, state.pauseUntil);
		const steps = quietSince > 0 ? Math.floor((now - quietSince) / stepMs) : 0;
		if (steps > 0) {
			effectiveLimit = Math.min(cfg.maxConcurrency, effectiveLimit + steps);
			lastRecoveryAt = now;
			if (effectiveLimit >= cfg.maxConcurrency) {
				nextBackoffMs = cfg.initialBackoffMs;
				recoveredAt = 0;
			}
		}
	}
	return {
		effectiveLimit,
		pauseUntil: state.pauseUntil,
		nextBackoffMs,
		lastRateLimitAt: state.lastRateLimitAt,
		lastRecoveryAt,
		providerHealth: state.providerHealth,
		downSince: state.downSince,
		nextProbeAt: state.nextProbeAt,
		probeSlotId,
		recoveredAt,
		slots: liveSlots
	};
}

function makeProviderDownTimeoutError(downSince: number, maxWaitMs: number): Error {
	const sinceIso = new Date(downSince).toISOString();
	const secs = Math.max(1, Math.round(maxWaitMs / 1000));
	const err = new Error(
		`Muse provider remained down (waiting for provider since ${sinceIso}; exceeded ${secs}s max wait); no attempt counted, no page fault — run --resume once provider recovers.`
	);
	(err as { code?: string }).code = 'PROVIDER_DOWN';
	return err;
}

type AcquireStepOutcome =
	| { acquired: true; slotId: string; isProbe: boolean }
	| { acquired: false; expired: true; downSince: number }
	| { acquired: false; expired: false; waitingOutage: boolean; downSince: number; waitMs: number };

function tryAcquireUnderLock(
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
			const state = reconcileState(readState(cfg.stateDir, cfg), now, cfg);
			const step = tryAcquireUnderLock(state, now, outageOrigin, cfg);
			writeState(cfg.stateDir, state);
			return step;
		});
		if (outcome.acquired) {
			let released = false;
			const release = async () => {
				if (released) return;
				released = true;
				await withLimiterLock(cfg.stateDir, () => {
					const state = readState(cfg.stateDir, cfg);
					state.slots = state.slots.filter((s) => s.id !== outcome.slotId);
					if (state.probeSlotId === outcome.slotId) state.probeSlotId = null;
					writeState(cfg.stateDir, state);
				}).catch(() => undefined);
			};
			return { slotId: outcome.slotId, waitedMs: Date.now() - waitStart, isProbe: outcome.isProbe, release };
		}
		if (outcome.expired) {
			throw makeProviderDownTimeoutError(outcome.downSince, cfg.outageMaxWaitMs);
		}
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

export async function recordMuseProviderDown(
	overrides?: Partial<MuseLimiterConfig>
): Promise<{ downSince: number; nextProbeAt: number; probeIntervalMs: number }> {
	const cfg = resolveMuseLimiterConfig(overrides);
	return withLimiterLock(cfg.stateDir, () => {
		const now = Date.now();
		const state = reconcileState(readState(cfg.stateDir, cfg), now, cfg);
		state.providerHealth = 'down';
		state.downSince = state.downSince > 0 ? state.downSince : now;
		state.effectiveLimit = 1;
		state.probeSlotId = null;
		state.nextProbeAt = now + cfg.outageProbeIntervalMs;
		state.pauseUntil = Math.max(state.pauseUntil, state.nextProbeAt);
		state.recoveredAt = 0;
		writeState(cfg.stateDir, state);
		return {
			downSince: state.downSince,
			nextProbeAt: state.nextProbeAt,
			probeIntervalMs: cfg.outageProbeIntervalMs
		};
	});
}

export async function recordMuseProviderHealthy(
	overrides?: Partial<MuseLimiterConfig>
): Promise<{ recovered: boolean; effectiveLimit: number }> {
	const cfg = resolveMuseLimiterConfig(overrides);
	return withLimiterLock(cfg.stateDir, () => {
		const now = Date.now();
		const state = reconcileState(readState(cfg.stateDir, cfg), now, cfg);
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
		writeState(cfg.stateDir, state);
		return { recovered: true, effectiveLimit: state.effectiveLimit };
	});
}

export async function inspectMuseLimiter(overrides?: Partial<MuseLimiterConfig>): Promise<MuseLimiterState> {
	const cfg = resolveMuseLimiterConfig(overrides);
	return withLimiterLock(cfg.stateDir, () => reconcileState(readState(cfg.stateDir, cfg), Date.now(), cfg));
}
