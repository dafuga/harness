import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, test, vi } from 'vitest';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { trackerJobsLease } from '../../../src/services/projects-sessions/tracker-node-service/trackerJobsLease';
import { runMacStartPermits } from '../../../src/services/projects-sessions/tracker-node-service/trackerMacStartPermits';
import type { TrackerSpokeRequest } from '../../../src/services/projects-sessions/TrackerSpokeSyncService.types';

let db: DatabaseSync;
afterEach(() => db?.close());

function setupRuntime() {
	db = new DatabaseSync(':memory:');
	const runtime = new TrackerNativeRuntimeService(db, {
		node: 'daniel-primary-mbp',
		role: 'spoke',
		now: () => 1_000_000
	});
	runtime.store.writeMeta({
		hub_db_id: 'hub-db-1',
		pull_cursor: '0'
	});
	runtime.spokeConnected = () => true;
	return runtime;
}

test('secondary job renewal failure keeps mac-supervisor and healthy jobs leased with bounded refresh', async () => {
	const runtime = setupRuntime();
	const timeouts: number[] = [];
	const signals: AbortSignal[] = [];
	const generations = new Map<string, number>();
	let failBackup = false;
	const transport = vi.fn(async (req: TrackerSpokeRequest, signal: AbortSignal) => {
		timeouts.push(req.timeoutMs);
		signals.push(signal);
		const body = JSON.parse(req.body ?? '{}') as {
			job: string;
			action: string;
			generation: number;
		};
		if (failBackup && body.job === 'backup') {
			throw new DOMException('The operation timed out.', 'TimeoutError');
		}
		const next = body.action === 'acquire' ? body.generation + 1 : body.generation;
		generations.set(body.job, next);
		return { allowed: true, generation: next, expiresAt: 1_030_000 };
	});
	const link = { secret: 'secret-key-fixture', nodeScoped: true, transport };
	const stop = new AbortController();
	const lease = trackerJobsLease(runtime, link, () => 1_000_000, ['starts', 'backup']);

	const first = (await lease.refresh(stop.signal))!;
	expect(first.grants.has('mac-supervisor')).toBe(true);
	expect(first.grants.has('starts')).toBe(true);
	expect(first.grants.has('backup')).toBe(true);
	expect(Math.max(...timeouts)).toBeLessThanOrEqual(5_000);
	expect(signals[0]).not.toBe(stop.signal);
	expect(signals[0]).not.toBe(first.signal);

	failBackup = true;
	const second = await lease.refresh(stop.signal);
	expect(second).toBeDefined();
	expect(second?.grants.has('mac-supervisor')).toBe(true);
	expect(second?.grants.has('starts')).toBe(true);
	expect(second?.grants.has('backup')).toBe(false);
	expect(first.valid()).toBe(false);

	// Primary mac-supervisor failure must still drop the whole lease.
	transport.mockRejectedValue(new DOMException('The operation timed out.', 'TimeoutError'));
	expect(await lease.refresh(stop.signal)).toBeUndefined();
	expect(second?.valid()).toBe(false);
});

test('starts-relay uses short poll timeouts and recovers from TimeoutError', async () => {
	const runtime = setupRuntime();
	const stop = new AbortController();
	const polls: { timeoutMs: number; waitMs: number }[] = [];
	const results: number[] = [];
	let attempts = 0;
	const transport = vi.fn(async (req: TrackerSpokeRequest) => {
		const body = JSON.parse(req.body ?? '{}') as { waitMs?: number };
		if (req.pathAndQuery === '/sync/starts/poll') {
			polls.push({ timeoutMs: req.timeoutMs, waitMs: body.waitMs ?? 0 });
			attempts++;
			if (attempts === 1) throw new DOMException('The operation timed out.', 'TimeoutError');
			if (attempts === 2) {
				return {
					active: true,
					requests: [
						{ operation: 'op-1', scope: 'automatic', id: 'it1', token: 't1', peer: 'dcnuc3' }
					]
				};
			}
			stop.abort();
			return { active: false, requests: [] };
		}
		results.push(req.timeoutMs);
		return { ok: true };
	});
	const link = { secret: 'secret-key-fixture', nodeScoped: true, transport };
	const jobsRuntime = {
		permitAutomatic: () => true
	} as TrackerNativeRuntimeService;
	const onError = vi.fn();
	const term = {
		grants: new Map([['starts', 1]]),
		signal: stop.signal,
		valid: () => !stop.signal.aborted,
		abort: () => stop.abort()
	};

	await runMacStartPermits(runtime, jobsRuntime, { link, owner: 'mac-1', term }, onError);
	expect(polls[0].waitMs).toBeLessThanOrEqual(2_000);
	expect(polls[0].timeoutMs).toBeLessThanOrEqual(4_000);
	expect(results[0]).toBeLessThanOrEqual(2_500);
	expect(onError).toHaveBeenCalledTimes(1);
});
