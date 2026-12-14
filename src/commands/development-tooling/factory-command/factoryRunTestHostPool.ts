import { randomBytes } from 'node:crypto';
import type {
	TestHostEntry,
	TestHostFailoverResult,
	TestHostPoolOptions,
	TestHostSlot,
	TestHostSlotLease
} from './factoryRunTestHostPool.types';
import {
	DEFAULT_POOL_MAX_WAIT_MS,
	DEFAULT_POOL_POLL_MS,
	DEFAULT_POOL_STALE_SLOT_MS,
	resolveTestHostPool,
	resolveTestHostPoolStateDir
} from './factoryRunTestHostPoolConfig';
import {
	defaultIsPidAlive,
	defaultPoolSleep,
	prunePoolSlots,
	readPoolState,
	withPoolLock,
	writePoolState
} from './factoryRunTestHostPoolState';
import { isSshConnectionError } from './factoryRunUiPartSshRetry';

/** Pick the eligible host with the most free places (tie-break: free/places ratio, then config order). */
export function pickHostByFreePlaces(
	hosts: readonly TestHostEntry[],
	activeSlots: readonly TestHostSlot[]
): TestHostEntry | undefined {
	const counts = new Map<string, number>();
	for (const slot of activeSlots) {
		counts.set(slot.host, (counts.get(slot.host) ?? 0) + 1);
	}
	let best: TestHostEntry | undefined;
	let bestFree = 0;
	let bestRatio = -1;
	for (const entry of hosts) {
		const used = counts.get(entry.host) ?? 0;
		const free = entry.places - used;
		if (free <= 0) continue;
		const ratio = free / entry.places;
		if (free > bestFree || (free === bestFree && ratio > bestRatio)) {
			best = entry;
			bestFree = free;
			bestRatio = ratio;
		}
	}
	return best;
}

function createSlotRelease(
	stateDir: string,
	slotId: string,
	now: () => number,
	sleep: (ms: number) => Promise<void>
): () => Promise<void> {
	let released = false;
	return async () => {
		if (released) return;
		released = true;
		await withPoolLock(stateDir, now, sleep, () => {
			const state = readPoolState(stateDir);
			state.slots = state.slots.filter((s) => s.id !== slotId);
			writePoolState(stateDir, state);
		}).catch(() => undefined);
	};
}

/** Acquire one slot on the eligible host with the most free places; waits until a place frees. */
export async function acquireTestHostSlot(options: TestHostPoolOptions = {}): Promise<TestHostSlotLease> {
	const env = options.env ?? process.env;
	const stateDir = options.stateDir ?? resolveTestHostPoolStateDir(env);
	const staleMs = options.staleSlotMs ?? DEFAULT_POOL_STALE_SLOT_MS;
	const pollMs = options.pollMs ?? DEFAULT_POOL_POLL_MS;
	const maxWaitMs = options.maxWaitMs ?? DEFAULT_POOL_MAX_WAIT_MS;
	const now = options.now ?? (() => Date.now());
	const sleep = options.sleep ?? defaultPoolSleep;
	const pidAlive = options.isPidAlive ?? defaultIsPidAlive;
	const hosts = resolveTestHostPool({
		hosts: options.hosts,
		capability: options.capability,
		excludeHosts: options.excludeHosts,
		env
	});
	if (!hosts.length) {
		throw Object.assign(new Error('No eligible remote test hosts available'), {
			code: 'HOST_UNREACHABLE',
			stage: 'host'
		});
	}
	const start = now();
	for (;;) {
		const acquired = await withPoolLock(stateDir, now, sleep, () => {
			const ts = now();
			const state = readPoolState(stateDir);
			state.slots = prunePoolSlots(state.slots, ts, staleMs, pidAlive);
			const chosen = pickHostByFreePlaces(hosts, state.slots);
			if (!chosen) {
				writePoolState(stateDir, state);
				return undefined;
			}
			const slotId = `slot-${randomBytes(6).toString('hex')}`;
			state.slots.push({
				id: slotId,
				host: chosen.host,
				pid: process.pid,
				acquiredAt: ts,
				heartbeatAt: ts,
				...(options.stageDir ? { stageDir: options.stageDir } : {})
			});
			writePoolState(stateDir, state);
			return { chosen, slotId, ts };
		});
		if (acquired) {
			return {
				host: acquired.chosen.host,
				entry: acquired.chosen,
				slotId: acquired.slotId,
				waitedMs: Math.max(0, acquired.ts - start),
				release: createSlotRelease(stateDir, acquired.slotId, now, sleep)
			};
		}
		if (now() - start >= maxWaitMs) {
			throw Object.assign(
				new Error(`Timed out waiting for a free test host place after ${maxWaitMs}ms`),
				{ code: 'E_TEST_HOST_POOL_TIMEOUT', stage: 'host' }
			);
		}
		await sleep(pollMs);
	}
}

/** True when an error indicates the target host did not answer / could not be reached. */
export function isTestHostUnreachableError(error: unknown): boolean {
	if (!(error instanceof Error)) return false;
	const rec = error as Error & { code?: unknown; exitCode?: unknown; stderr?: unknown };
	if (rec.code === 'HOST_UNREACHABLE') return true;
	const exitCode = typeof rec.exitCode === 'number' ? rec.exitCode : 0;
	const text = `${error.message} ${typeof rec.stderr === 'string' ? rec.stderr : ''}`;
	return isSshConnectionError(exitCode, text);
}

/**
 * Run work on the host with the most free places, falling back to remaining
 * eligible hosts if a computer does not answer. Non-connection errors propagate immediately.
 */
export async function runWithTestHostFailover<T>(
	options: TestHostPoolOptions,
	runOnHost: (lease: TestHostSlotLease) => Promise<T>
): Promise<TestHostFailoverResult<T>> {
	const excluded = new Set<string>(options.excludeHosts ?? []);
	const triedHosts: string[] = [];
	let lastError: unknown;
	for (;;) {
		const remaining = resolveTestHostPool({
			hosts: options.hosts,
			capability: options.capability,
			excludeHosts: excluded,
			env: options.env
		});
		if (!remaining.length) {
			if (lastError) throw lastError;
			throw Object.assign(new Error('No eligible remote test hosts available'), {
				code: 'HOST_UNREACHABLE',
				stage: 'host'
			});
		}
		const lease = await acquireTestHostSlot({ ...options, hosts: remaining, excludeHosts: excluded });
		triedHosts.push(lease.host);
		try {
			const result = await runOnHost(lease);
			return { result, host: lease.host, entry: lease.entry, triedHosts };
		} catch (error) {
			if (!isTestHostUnreachableError(error)) throw error;
			lastError = error;
			excluded.add(lease.host);
		} finally {
			await lease.release();
		}
	}
}
