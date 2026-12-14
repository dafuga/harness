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
	MUSE_OUTAGE_MAX_WAIT_MS,
	MUSE_OUTAGE_PROBE_INTERVAL_MS,
	MUSE_OUTAGE_RAMP_STEP_MS,
	MUSE_QUIET_RECOVERY_MS,
	acquireMuseSlot,
	classifyMuseTraceEvents,
	inspectMuseLimiter,
	readMuseTraceStatusSince,
	recordMuseProviderDown,
	recordMuseRateLimit,
	resolveMuseLimiterConfig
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

	it('detects 429 vs 503 from Muse bootstrap cli-*.log when stdout/stderr only prints "retrying meta model stream"', async () => {
		await withTempDir('muse-trace-real-', async (dir) => {
			// 1. Real muse behavior on 429: NO "429" on stdout/stderr, only "retrying meta model stream" + cli-*.log status
			const stateDir1 = join(dir, 'limiter-429');
			const traceDir1 = join(dir, 'trace-429');
			mkdirSync(traceDir1, { recursive: true });
			const fake429 = join(dir, 'fake-real-429.sh');
			const log429 = join(traceDir1, 'cli-1001.log');
			writeFileSync(
				fake429,
				[
					'#!/bin/sh',
					'ts=$(date -u +"%Y-%m-%dT%H:%M:%SZ")',
					`echo "$ts WARN provider_request.lifecycle http_status=429 reason=\\"rate_limited\\" secret_token=DO_NOT_PRINT" >> "${log429}"`,
					'echo "retrying meta model stream in 1200 ms" >&2',
					'sleep 30'
				].join('\n')
			);
			chmodSync(fake429, 0o755);

			let err429: unknown;
			try {
				await museSubscription(dir, baseReq, 'hello', {
					bin: fake429,
					timeoutMs: 350,
					limiter: { stateDir: stateDir1, traceDir: traceDir1, initialBackoffMs: 120, maxBackoffMs: 500, pollMs: 15 }
				});
			} catch (e) {
				err429 = e;
			}
			const e429 = err429 as Error & { code?: string };
			expect(e429.code).toBe('RATE_LIMITED');
			expect(e429.message).not.toContain('DO_NOT_PRINT');
			const st429 = await inspectMuseLimiter({ stateDir: stateDir1, traceDir: traceDir1 });
			expect(st429.effectiveLimit).toBe(1);
			expect(st429.pauseUntil).toBeGreaterThan(Date.now());

			// 2. Real muse behavior on 503: NO "503" on stdout/stderr, only "retrying meta model stream" + cli-*.log 503 -> PROVIDER_DOWN with pause
			const stateDir2 = join(dir, 'limiter-503');
			const traceDir2 = join(dir, 'trace-503');
			mkdirSync(traceDir2, { recursive: true });
			const fake503 = join(dir, 'fake-real-503.sh');
			const log503 = join(traceDir2, 'cli-1002.log');
			writeFileSync(
				fake503,
				[
					'#!/bin/sh',
					'ts=$(date -u +"%Y-%m-%dT%H:%M:%SZ")',
					`echo "$ts WARN provider_request.lifecycle http_status=503 reason=\\"server_error\\" secret_token=DO_NOT_PRINT" >> "${log503}"`,
					'echo "retrying meta model stream in 1500 ms" >&2',
					'sleep 30'
				].join('\n')
			);
			chmodSync(fake503, 0o755);

			let err503: unknown;
			try {
				await museSubscription(dir, baseReq, 'hello', {
					bin: fake503,
					timeoutMs: 350,
					limiter: { stateDir: stateDir2, traceDir: traceDir2, initialBackoffMs: 120, maxBackoffMs: 500, pollMs: 15 }
				});
			} catch (e) {
				err503 = e;
			}
			const e503 = err503 as Error & { code?: string };
			expect(e503.code).toBe('PROVIDER_DOWN');
			expect(e503.message).not.toContain('DO_NOT_PRINT');
			const st503 = await inspectMuseLimiter({ stateDir: stateDir2, traceDir: traceDir2 });
			expect(st503.effectiveLimit).toBe(1);
			expect(st503.pauseUntil).toBeGreaterThan(Date.now());

			// 3. Missing trace dir returns { has429: false, has5xx: false } cleanly
			expect(readMuseTraceStatusSince(Date.now(), join(dir, 'nonexistent-trace'))).toEqual({
				has429: false,
				has5xx: false
			});
		});
	});

	it('replays tonight 04:02-04:12 status+time timeline (429 burst then 503/504 outage)', () => {
		// Status and timestamp summary from 2026-12-14 04:02Z-04:12Z (no tokens or log text)
		const timeline = [
			...Array.from({ length: 6 }, (_, i) => ({ tsMs: Date.parse(`2026-12-14T04:02:${String(i * 8).padStart(2, '0')}Z`), status: 429, reason: 'rate_limited' })),
			...Array.from({ length: 10 }, (_, i) => ({ tsMs: Date.parse(`2026-12-14T04:03:${String(i * 5).padStart(2, '0')}Z`), status: 429, reason: 'rate_limited' })),
			...Array.from({ length: 8 }, (_, i) => ({ tsMs: Date.parse(`2026-12-14T04:04:${String(i * 6).padStart(2, '0')}Z`), status: 429, reason: 'rate_limited' })),
			...Array.from({ length: 3 }, (_, i) => ({ tsMs: Date.parse(`2026-12-14T04:05:${String(i * 10).padStart(2, '0')}Z`), status: 429, reason: 'rate_limited' })),
			{ tsMs: Date.parse('2026-12-14T04:05:45Z'), status: 503, reason: 'server_error' },
			{ tsMs: Date.parse('2026-12-14T04:07:15Z'), status: 503, reason: 'server_error' },
			{ tsMs: Date.parse('2026-12-14T04:09:10Z'), status: 503, reason: 'server_error' },
			{ tsMs: Date.parse('2026-12-14T04:09:40Z'), status: 429, reason: 'rate_limited' },
			{ tsMs: Date.parse('2026-12-14T04:10:15Z'), status: 503, reason: 'server_error' },
			{ tsMs: Date.parse('2026-12-14T04:11:20Z'), status: 503, reason: 'server_error' },
			{ tsMs: Date.parse('2026-12-14T04:12:10Z'), status: 503, reason: 'server_error' },
			{ tsMs: Date.parse('2026-12-14T04:12:40Z'), status: 504, reason: 'server_error' }
		];

		// During 04:02-04:04 burst: 429 only -> RATE_LIMITED
		const burst = timeline.filter((e) => e.tsMs < Date.parse('2026-12-14T04:05:00Z'));
		expect(classifyMuseTraceEvents(burst, Date.parse('2026-12-14T04:02:00Z'))).toEqual({
			has429: true,
			has5xx: false
		});

		// During 04:07-04:08 outage: 503 only -> PROVIDER_DOWN
		const outageOnly = timeline.filter(
			(e) => e.tsMs >= Date.parse('2026-12-14T04:07:00Z') && e.tsMs < Date.parse('2026-12-14T04:09:00Z')
		);
		expect(classifyMuseTraceEvents(outageOnly, Date.parse('2026-12-14T04:07:00Z'))).toEqual({
			has429: false,
			has5xx: true
		});

		// During 04:10-04:12 outage: 503 + 504 -> PROVIDER_DOWN
		expect(classifyMuseTraceEvents(timeline, Date.parse('2026-12-14T04:10:00Z'))).toEqual({
			has429: false,
			has5xx: true
		});
	});

	it('defaults provider health check to 2.5m probe, 3m ramp, and 6h max wait outside Vitest', () => {
		expect(MUSE_OUTAGE_PROBE_INTERVAL_MS).toBeGreaterThanOrEqual(120_000);
		expect(MUSE_OUTAGE_PROBE_INTERVAL_MS).toBeLessThanOrEqual(180_000);
		expect(MUSE_OUTAGE_RAMP_STEP_MS).toBe(180_000);
		expect(MUSE_OUTAGE_MAX_WAIT_MS).toBe(6 * 60 * 60 * 1000);

		const prevVitest = process.env.VITEST;
		const prevEnv = process.env.HARNESS_MUSE_OUTAGE_MAX_WAIT_MS;
		try {
			delete process.env.VITEST;
			delete process.env.HARNESS_MUSE_OUTAGE_MAX_WAIT_MS;
			const cfg = resolveMuseLimiterConfig();
			expect(cfg.outageMaxWaitMs).toBe(6 * 60 * 60 * 1000);
			expect(cfg.outageProbeIntervalMs).toBe(150_000);
			expect(cfg.outageRampStepMs).toBe(180_000);
		} finally {
			if (prevVitest !== undefined) process.env.VITEST = prevVitest;
			else delete process.env.VITEST;
			if (prevEnv !== undefined) process.env.HARNESS_MUSE_OUTAGE_MAX_WAIT_MS = prevEnv;
			else delete process.env.HARNESS_MUSE_OUTAGE_MAX_WAIT_MS;
		}
	});

	it('waits on PROVIDER_DOWN with single-call probing (down 3x then up), emits status, continues and ramps 1 -> 2 -> 3', async () => {
		await withTempDir('muse-outage-recover-', async (dir) => {
			const stateDir = join(dir, 'limiter');
			const traceDir = join(dir, 'trace');
			mkdirSync(traceDir, { recursive: true });
			const countFile = join(dir, 'calls.count');
			const eventsFile = join(dir, 'events.log');
			const lockDir = join(dir, 'count.lock');
			const fakeBin = join(dir, 'fake-outage-muse.sh');
			writeFileSync(countFile, '0');
			writeFileSync(
				fakeBin,
				[
					'#!/bin/sh',
					`while ! mkdir "${lockDir}" 2>/dev/null; do sleep 0.01; done`,
					`n=$(cat "${countFile}")`,
					'n=$((n + 1))',
					`echo "$n" > "${countFile}"`,
					`echo "START $n" >> "${eventsFile}"`,
					`rmdir "${lockDir}"`,
					'sleep 0.04',
					`echo "END $n" >> "${eventsFile}"`,
					'if [ "$n" -le 3 ]; then',
					'  echo "retrying meta model stream in 500 ms" >&2',
					'  echo "503 Service Unavailable" >&2',
					'  exit 1',
					'fi',
					'echo \'{"ok":true}\''
				].join('\n')
			);
			chmodSync(fakeBin, 0o755);

			const statusLines: string[] = [];
			const limiter = {
				stateDir,
				traceDir,
				maxConcurrency: 3,
				outageProbeIntervalMs: 80,
				outageMaxWaitMs: 5_000,
				outageRampStepMs: 400,
				pollMs: 15,
				onStatus: (line: string) => statusLines.push(line)
			};

			// Start caller 1 (hits down #1 -> marks providerHealth = down), wait until limiter records down, then join callers 2 and 3
			const p1 = museSubscription(dir, baseReq, 'one', { bin: fakeBin, timeoutMs: 2_000, limiter });
			for (let i = 0; i < 100; i++) {
				const st = await inspectMuseLimiter(limiter);
				if (st.providerHealth === 'down') break;
				await new Promise((r) => setTimeout(r, 15));
			}
			const stDown = await inspectMuseLimiter(limiter);
			expect(stDown.providerHealth).toBe('down');
			const p2 = museSubscription(dir, baseReq, 'two', { bin: fakeBin, timeoutMs: 2_000, limiter });
			const p3 = museSubscription(dir, baseReq, 'three', { bin: fakeBin, timeoutMs: 2_000, limiter });

			const results = await Promise.all([p1, p2, p3]);
			expect(results.map((r) => r.data)).toEqual([{ ok: true }, { ok: true }, { ok: true }]);

			// Status line emitted with ISO timestamp
			expect(statusLines.some((l) => /^waiting for provider since \d{4}-\d{2}-\d{2}T/.test(l))).toBe(true);

			// Verify concurrency during outage probes (calls 1..4) never exceeded 1
			let active = 0;
			let maxDuringOutage = 0;
			for (const line of readFileSync(eventsFile, 'utf8').trim().split('\n')) {
				const [kind, numStr] = line.split(' ');
				const num = Number(numStr);
				if (kind === 'START') {
					active++;
					if (num <= 4 && active > maxDuringOutage) maxDuringOutage = active;
				} else if (kind === 'END') {
					active--;
				}
			}
			expect(maxDuringOutage).toBe(1);

			// After recovery: healthy, starts at effectiveLimit 1, then ramps +1 per outageRampStepMs (400ms)
			const stImmediate = await inspectMuseLimiter(limiter);
			expect(stImmediate.providerHealth).toBe('healthy');
			expect(stImmediate.effectiveLimit).toBe(1);

			const waitToStep2 = Math.max(20, stImmediate.recoveredAt + 460 - Date.now());
			await new Promise((r) => setTimeout(r, waitToStep2));
			const stRamp2 = await inspectMuseLimiter(limiter);
			expect(stRamp2.effectiveLimit).toBe(2);

			await new Promise((r) => setTimeout(r, 430));
			const stRamp3 = await inspectMuseLimiter(limiter);
			expect(stRamp3.effectiveLimit).toBe(3);
		});
	});

	it('stops waiting and throws PROVIDER_DOWN once outageMaxWaitMs is exceeded', async () => {
		await withTempDir('muse-outage-maxwait-', async (dir) => {
			const stateDir = join(dir, 'limiter');
			const traceDir = join(dir, 'trace');
			mkdirSync(traceDir, { recursive: true });
			const fakeDown = join(dir, 'fake-always-down.sh');
			writeFileSync(
				fakeDown,
				['#!/bin/sh', 'echo "retrying meta model stream in 500 ms" >&2', 'echo "503 Service Unavailable" >&2', 'exit 1'].join('\n')
			);
			chmodSync(fakeDown, 0o755);

			const statusLines: string[] = [];
			const limiter = {
				stateDir,
				traceDir,
				outageProbeIntervalMs: 80,
				outageMaxWaitMs: 220,
				pollMs: 15,
				onStatus: (line: string) => statusLines.push(line)
			};

			await recordMuseProviderDown(limiter);
			let caught: unknown;
			try {
				await museSubscription(dir, baseReq, 'hello', { bin: fakeDown, timeoutMs: 1_000, limiter });
			} catch (err) {
				caught = err;
			}
			const e = caught as Error & { code?: string };
			expect(e?.code).toBe('PROVIDER_DOWN');
			expect(e?.message).toContain('waiting for provider since ');
			expect(statusLines.some((l) => l.startsWith('waiting for provider since '))).toBe(true);
		});
	});
});
