import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { museSubscription } from '../src/commands/development-tooling/factory-command/factoryRunMuse';
import {
	MUSE_BACKOFF_INITIAL_MS,
	MUSE_BACKOFF_MAX_MS,
	MUSE_MAX_CONCURRENCY,
	MUSE_QUIET_RECOVERY_MS,
	acquireMuseSlot,
	inspectMuseLimiter,
	recordMuseRateLimit
} from '../src/commands/development-tooling/factory-command/factoryRunMuseLimiter';
import { isLimitStepFailure } from '../src/commands/development-tooling/factory-command/factoryRunResume';
import type { FactoryRunModelRequest } from '../src/commands/development-tooling/factory-command/factoryRun.types';
import { withTempDir } from './support/temporary';

const baseReq = {
	factory: 'UIBuildFactory',
	stepId: 'code-part',
	model: 'muse-ember-1.1',
	effort: 'medium',
	prompt: 'return json',
	inputs: {},
	schema: z.object({ ok: z.boolean() })
} as unknown as FactoryRunModelRequest;

describe('shared Mac-wide Muse concurrency limiter and 429 backoff', () => {
	it('has configured defaults: max 3 concurrent, 30s..300s backoff, 10m quiet recovery', () => {
		expect(MUSE_MAX_CONCURRENCY).toBe(3);
		expect(MUSE_BACKOFF_INITIAL_MS).toBe(30_000);
		expect(MUSE_BACKOFF_MAX_MS).toBe(300_000);
		expect(MUSE_QUIET_RECOVERY_MS).toBe(600_000);
	});

	it('caps 5 parallel fake-muse starts to at most 3 running at once', async () => {
		await withTempDir('muse-limit-5-', async (dir) => {
			const stateDir = join(dir, 'limiter');
			const eventsFile = join(dir, 'events.log');
			const fakeBin = join(dir, 'fake-muse.sh');
			writeFileSync(
				fakeBin,
				[
					'#!/bin/sh',
					`echo "+1" >> "${eventsFile}"`,
					'sleep 0.18',
					`echo "-1" >> "${eventsFile}"`,
					'echo \'{"ok": true}\''
				].join('\n')
			);
			chmodSync(fakeBin, 0o755);

			const runs = Array.from({ length: 5 }, (_, i) => {
				const work = join(dir, `slot-${i}`);
				mkdirSync(work, { recursive: true });
				return museSubscription(work, baseReq, `req-${i}`, {
					bin: fakeBin,
					timeoutMs: 3000,
					limiter: { stateDir, maxConcurrency: 3, pollMs: 20 }
				});
			});
			const results = await Promise.all(runs);
			expect(results).toHaveLength(5);
			for (const r of results) expect(r.data).toEqual({ ok: true });

			let cur = 0;
			let peak = 0;
			for (const line of readFileSync(eventsFile, 'utf8').trim().split('\n')) {
				cur += line.trim() === '+1' ? 1 : -1;
				if (cur > peak) peak = cur;
			}
			expect(peak).toBeGreaterThanOrEqual(2);
			expect(peak).toBeLessThanOrEqual(3);
			const state = await inspectMuseLimiter({ stateDir, maxConcurrency: 3 });
			expect(state.slots).toHaveLength(0);
		});
	});

	it('does not count waiting time towards the per-call timeout', async () => {
		await withTempDir('muse-limit-wait-', async (dir) => {
			const stateDir = join(dir, 'limiter');
			const fakeBin = join(dir, 'fake-muse-150ms.sh');
			writeFileSync(fakeBin, '#!/bin/sh\nsleep 0.16\necho \'{"ok": true}\'\n');
			chmodSync(fakeBin, 0o755);

			const runs = [0, 1].map((i) => {
				const work = join(dir, `slot-${i}`);
				mkdirSync(work, { recursive: true });
				// Total elapsed for slot 1 is ~320ms > timeoutMs 260ms, but execution is only ~160ms.
				return museSubscription(work, baseReq, `req-${i}`, {
					bin: fakeBin,
					timeoutMs: 260,
					limiter: { stateDir, maxConcurrency: 1, pollMs: 15 }
				});
			});
			const results = await Promise.all(runs);
			expect(results.map((r) => r.data)).toEqual([{ ok: true }, { ok: true }]);
		});
	});

	it('frees slots held by a crashed process (dead PID) or expired age', async () => {
		await withTempDir('muse-limit-crash-', async (dir) => {
			const stateDir = join(dir, 'limiter');
			mkdirSync(stateDir, { recursive: true });
			// Spawn a real child and SIGKILL it so we have a guaranteed dead PID.
			const doomed = spawn('sleep', ['30']);
			const deadPid = doomed.pid!;
			doomed.kill('SIGKILL');
			await new Promise<void>((resolve) => doomed.once('exit', () => resolve()));

			const now = Date.now();
			writeFileSync(
				join(stateDir, 'state.json'),
				JSON.stringify({
					effectiveLimit: 1,
					pauseUntil: 0,
					nextBackoffMs: 30_000,
					lastRateLimitAt: 0,
					lastRecoveryAt: 0,
					slots: [
						{ id: 'crashed-slot', pid: deadPid, startedAt: now, maxAgeMs: 60_000 },
						{ id: 'aged-slot', pid: process.pid, startedAt: now - 120_000, maxAgeMs: 60_000 }
					]
				})
			);

			const lease = await acquireMuseSlot({ stateDir, maxConcurrency: 1, pollMs: 15 });
			expect(lease.waitedMs).toBeLessThan(200);
			await lease.release();
			const after = await inspectMuseLimiter({ stateDir, maxConcurrency: 1 });
			expect(after.slots).toHaveLength(0);
		});
	});

	it('classifies HTTP 429 as RATE_LIMITED (not PROVIDER_DOWN), drops to 1 with doubling backoff, and recovers after quiet window', async () => {
		await withTempDir('muse-limit-429-', async (dir) => {
			const stateDir = join(dir, 'limiter');
			const fakeBin = join(dir, 'fake-muse-429.sh');
			writeFileSync(fakeBin, '#!/bin/sh\necho "HTTP 429 Too Many Requests" >&2\nexit 1\n');
			chmodSync(fakeBin, 0o755);

			const limOpts = {
				stateDir,
				maxConcurrency: 3,
				initialBackoffMs: 60,
				maxBackoffMs: 200,
				quietRecoveryMs: 80,
				pollMs: 15
			};

			let caught: unknown;
			try {
				await museSubscription(dir, baseReq, 'hello', { bin: fakeBin, timeoutMs: 1000, limiter: limOpts });
			} catch (err) {
				caught = err;
			}
			const err = caught as Error & { code?: string };
			expect(err.code).toBe('RATE_LIMITED');
			expect(err.code).not.toBe('PROVIDER_DOWN');
			expect(
				isLimitStepFailure({
					stepId: 'code-part',
					status: 'failed',
					attempts: 0,
					costUsd: 0,
					outputs: [],
					error: err.message,
					errorCode: 'RATE_LIMITED'
				})
			).toBe(true);

			const s1 = await inspectMuseLimiter(limOpts);
			expect(s1.effectiveLimit).toBe(1);
			expect(s1.nextBackoffMs).toBe(120);

			// Second 429 doubles backoff (120 -> cap 200)
			const b2 = await recordMuseRateLimit(limOpts);
			expect(b2.pauseMs).toBe(120);
			expect(b2.nextBackoffMs).toBe(200);
			const b3 = await recordMuseRateLimit(limOpts);
			expect(b3.pauseMs).toBe(200);
			expect(b3.nextBackoffMs).toBe(200);

			// Wait for pause (200ms) + 1 quiet recovery window (80ms) -> effectiveLimit steps up from 1 to 2
			await new Promise((r) => setTimeout(r, 310));
			const recovered = await inspectMuseLimiter(limOpts);
			expect(recovered.effectiveLimit).toBeGreaterThanOrEqual(2);
		});
	});
});
