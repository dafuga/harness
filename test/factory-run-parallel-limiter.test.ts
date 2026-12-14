import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { factoryBuildConcurrencyConfig } from '../src/configs/agents-providers/factoryBuildConcurrencyConfig';
import {
	acquireMuseSlot,
	inspectMuseLimiter,
	recordMuseProviderDown,
	recordMuseRateLimit,
	withHydrogenSlot
} from '../src/commands/development-tooling/factory-command/factoryRunMuseLimiter';
import { geminiFallbackGate, isRateLimitError } from '../src/commands/development-tooling/factory-command/factoryRunFallback';
import type { FactoryStepRun } from '../src/commands/development-tooling/factory-command/factoryRunStep.types';
import { withTempDir } from './support/temporary';

const T0 = 1_770_000_000_000;
const MIN = 60_000;

describe('parallel build concurrency limiter (Ember ramp + Hydrogen overflow + memory pressure)', () => {
	it('ships with HOLD cap of 4 total in config and preserves 87% Gemini stop', () => {
		expect(factoryBuildConcurrencyConfig.emberStartConcurrency).toBe(3);
		expect(factoryBuildConcurrencyConfig.emberMaxConcurrency).toBe(4);
		expect(factoryBuildConcurrencyConfig.totalMaxConcurrency).toBe(4);
		expect(factoryBuildConcurrencyConfig.rampStepMs).toBe(3 * MIN);
		expect(factoryBuildConcurrencyConfig.cooldownAfterErrorMs).toBe(5 * MIN);
		expect(factoryBuildConcurrencyConfig.memoryPressureCriticalLevel).toBe(4);
		expect(factoryBuildConcurrencyConfig.memoryPressureWarnLevel).toBe(2);
		expect(factoryBuildConcurrencyConfig.memoryPressureWarnSpacingMs).toBe(MIN);
		expect(factoryBuildConcurrencyConfig.geminiWeeklyStopPercent).toBe(87);
	});

	it('ramps Ember 4 -> 5 -> 6 every 3 minutes and never exceeds maxConcurrency', async () => {
		await withTempDir('limiter-ramp-', async (dir) => {
			let now = T0;
			const cfg = {
				stateDir: join(dir, 'state'),
				initialConcurrency: 4,
				maxConcurrency: 6,
				totalMaxConcurrency: 10,
				rampStepMs: 3 * MIN,
				cooldownAfterErrorMs: 5 * MIN,
				now: () => now,
				readMemoryPressure: () => 0
			};
			const l0 = await acquireMuseSlot(cfg);
			expect((await inspectMuseLimiter(cfg)).effectiveLimit).toBe(4);
			await l0.release();

			now += 2 * MIN + 59_000;
			expect((await inspectMuseLimiter(cfg)).effectiveLimit).toBe(4);

			now = T0 + 3 * MIN;
			expect((await inspectMuseLimiter(cfg)).effectiveLimit).toBe(5);

			now = T0 + 6 * MIN;
			expect((await inspectMuseLimiter(cfg)).effectiveLimit).toBe(6);

			now = T0 + 12 * MIN;
			expect((await inspectMuseLimiter(cfg)).effectiveLimit).toBe(6);
		});
	});

	it('halves on 429 and on 503 (floor min 1) with no hard stop or pause', async () => {
		await withTempDir('limiter-halve-', async (dir) => {
			let now = T0;
			const cfg = {
				stateDir: join(dir, 'state'),
				initialConcurrency: 6,
				maxConcurrency: 6,
				totalMaxConcurrency: 10,
				errorWaveWindowMs: 15_000,
				now: () => now,
				readMemoryPressure: () => 0
			};
			const r429 = await recordMuseRateLimit(cfg);
			expect(r429.effectiveLimit).toBe(3);
			expect(r429.halved).toBe(true);
			expect(r429.pauseMs).toBe(0);

			now += 20_000; // new wave -> 503 halves 3 -> 1
			const r503 = await recordMuseProviderDown(cfg);
			expect(r503.effectiveLimit).toBe(1);
			expect(r503.halved).toBe(true);
			expect(r503.downSince).toBe(0);

			now += 20_000; // min 1
			const rFloor = await recordMuseRateLimit(cfg);
			expect(rFloor.effectiveLimit).toBe(1);

			expect(isRateLimitError(new Error('HTTP 429 too many requests'))).toBe(true);
			expect(isRateLimitError(new Error('HTTP 503 service unavailable'))).toBe(true);
		});
	});

	it('halves only once per error wave when two errors arrive close together', async () => {
		await withTempDir('limiter-wave-', async (dir) => {
			let now = T0;
			const cfg = {
				stateDir: join(dir, 'state'),
				initialConcurrency: 6,
				maxConcurrency: 6,
				totalMaxConcurrency: 10,
				errorWaveWindowMs: 15_000,
				now: () => now,
				readMemoryPressure: () => 0
			};
			const first = await recordMuseRateLimit(cfg);
			expect(first.effectiveLimit).toBe(3);
			expect(first.halved).toBe(true);

			now += 2_000;
			const second = await recordMuseProviderDown(cfg);
			expect(second.effectiveLimit).toBe(3);
			expect(second.halved).toBe(false);
		});
	});

	it('holds during 5 min cooldown after error and resumes ramp after 5 min quiet', async () => {
		await withTempDir('limiter-resume-', async (dir) => {
			let now = T0;
			const cfg = {
				stateDir: join(dir, 'state'),
				initialConcurrency: 6,
				maxConcurrency: 6,
				totalMaxConcurrency: 10,
				rampStepMs: 3 * MIN,
				cooldownAfterErrorMs: 5 * MIN,
				now: () => now,
				readMemoryPressure: () => 0
			};
			await recordMuseRateLimit(cfg);
			expect((await inspectMuseLimiter(cfg)).effectiveLimit).toBe(3);

			now += 4 * MIN + 59_000;
			expect((await inspectMuseLimiter(cfg)).effectiveLimit).toBe(3);

			now = T0 + 5 * MIN;
			expect((await inspectMuseLimiter(cfg)).effectiveLimit).toBe(3);

			now = T0 + 8 * MIN; // 5m cooldown + 3m ramp
			expect((await inspectMuseLimiter(cfg)).effectiveLimit).toBe(4);

			now = T0 + 11 * MIN;
			expect((await inspectMuseLimiter(cfg)).effectiveLimit).toBe(5);

			now = T0 + 14 * MIN;
			expect((await inspectMuseLimiter(cfg)).effectiveLimit).toBe(6);
		});
	});

	it('frees a slot held by a crashed process immediately', async () => {
		await withTempDir('limiter-dead-pid-', async (dir) => {
			const stateDir = join(dir, 'state');
			mkdirSync(stateDir, { recursive: true });
			const doomed = spawn('sleep', ['30']);
			const deadPid = doomed.pid!;
			doomed.kill('SIGKILL');
			await new Promise<void>((resolve) => doomed.once('exit', () => resolve()));

			writeFileSync(
				join(stateDir, 'state.json'),
				JSON.stringify({
					effectiveLimit: 1,
					slots: [{ id: 'dead-slot', pid: deadPid, startedAt: T0, maxAgeMs: 60_000, pool: 'ember' }]
				})
			);
			const lease = await acquireMuseSlot({
				stateDir,
				initialConcurrency: 1,
				maxConcurrency: 1,
				totalMaxConcurrency: 1,
				now: () => T0 + 1_000,
				readMemoryPressure: () => 0
			});
			expect(lease.pool).toBe('ember');
			expect(lease.slotId).not.toBe('dead-slot');
			await lease.release();
		});
	});

	it('overflows to Hydrogen beyond old cap of 3 and makes the 11th build wait', async () => {
		await withTempDir('limiter-total-10-', async (dir) => {
			let now = T0;
			const cfg = {
				stateDir: join(dir, 'state'),
				initialConcurrency: 6,
				maxConcurrency: 6,
				totalMaxConcurrency: 10,
				pollMs: 15,
				now: () => now,
				readMemoryPressure: () => 0
			};
			const leases = [];
			for (let i = 0; i < 6; i++) {
				const l = await acquireMuseSlot(cfg, {
					allowHydrogenOverflow: true,
					geminiQuotaCheck: async () => ({ allowed: true, reason: 'ok' })
				});
				expect(l.pool).toBe('ember');
				leases.push(l);
			}
			// Slots 7..10 overflow to Hydrogen (4 Hydrogen builds > old cap of 3).
			for (let i = 0; i < 4; i++) {
				const l = await acquireMuseSlot(cfg, {
					allowHydrogenOverflow: true,
					geminiQuotaCheck: async () => ({ allowed: true, reason: 'ok' })
				});
				expect(l.pool).toBe('hydrogen');
				expect(l.overflowReason).toBe('ember-slots-full');
				leases.push(l);
			}
			expect((await inspectMuseLimiter(cfg)).slots).toHaveLength(10);

			// 11th build must wait until one slot releases.
			let eleventhAcquired = false;
			const eleventhPromise = acquireMuseSlot(cfg, {
				allowHydrogenOverflow: true,
				geminiQuotaCheck: async () => ({ allowed: true, reason: 'ok' })
			}).then((l) => {
				eleventhAcquired = true;
				return l;
			});
			await new Promise((r) => setTimeout(r, 45));
			expect(eleventhAcquired).toBe(false);

			await leases[0].release();
			const eleventh = await eleventhPromise;
			expect(eleventhAcquired).toBe(true);
			expect(eleventh.pool).toBe('ember');
			await eleventh.release();
			for (const l of leases.slice(1)) await l.release();

			// Also verify withHydrogenSlot shares the same stateDir and allows >3 Hydrogen.
			const nested = await withHydrogenSlot(cfg, async () => 'ok');
			expect(nested).toBe('ok');
		});
	});

	it('respects 87% Gemini weekly stop: waits for an Ember place and does not fail', async () => {
		await withTempDir('limiter-gemini-87-', async (dir) => {
			const cfg = {
				stateDir: join(dir, 'state'),
				initialConcurrency: 1,
				maxConcurrency: 1,
				totalMaxConcurrency: 10,
				pollMs: 15,
				now: () => T0,
				readMemoryPressure: () => 0
			};
			const first = await acquireMuseSlot(cfg);
			let secondResolved = false;
			const secondPromise = acquireMuseSlot(cfg, {
				allowHydrogenOverflow: true,
				geminiQuotaCheck: async () => ({
					allowed: false,
					reason: 'gemini weekly quota at 87% (>= 87% stop)'
				})
			}).then((l) => {
				secondResolved = true;
				return l;
			});

			await new Promise((r) => setTimeout(r, 45));
			expect(secondResolved).toBe(false);

			await first.release();
			const second = await secondPromise;
			expect(secondResolved).toBe(true);
			expect(second.pool).toBe('ember');
			expect(second.overflowReason).toBeUndefined();
			await second.release();

			// geminiFallbackGate also honors 87% stop for ember-slots-full overflow.
			const fakeRun = {
				deps: {
					step: { id: 'code-part' },
					factoryName: 'UIBuildFactory',
					geminiQuotaCheck: async () => ({ allowed: false, reason: 'gemini weekly quota at 87%' })
				}
			} as unknown as FactoryStepRun;
			const gate = await geminiFallbackGate(fakeRun, { fromModel: 'muse-ember-1.1', reason: 'ember-slots-full' }, 0);
			expect(gate?.status).toBe('blocked');
			expect(gate?.blockedReason).toContain('87%');
		});
	});

	it('applies memory brake ONLY to new build starts, never to running builds next calls (levels 2 and 4)', async () => {
		await withTempDir('limiter-pressure-', async (dir) => {
			let now = T0;
			let pressure = 2;
			const cfg = {
				stateDir: join(dir, 'state'),
				initialConcurrency: 4,
				maxConcurrency: 4,
				totalMaxConcurrency: 4,
				pollMs: 15,
				memoryPressureCriticalLevel: 4,
				memoryPressureWarnLevel: 2,
				memoryPressureWarnSpacingMs: MIN,
				now: () => now,
				readMemoryPressure: () => pressure
			};

			// At level 2: first new build starts; three running builds get their next calls immediately without 60s spacing.
			const newBuild1 = await acquireMuseSlot(cfg, { isBuildStart: true });
			const running1 = await acquireMuseSlot(cfg);
			const running2 = await acquireMuseSlot(cfg);
			const running3 = await acquireMuseSlot(cfg);
			expect([running1, running2, running3].every((l) => l.pool === 'ember')).toBe(true);
			await running1.release();
			await running2.release();
			await running3.release();

			// Second new build within 60s at level 2 must wait.
			let secondBuildStarted = false;
			const p2 = acquireMuseSlot(cfg, { isBuildStart: true }).then((l) => {
				secondBuildStarted = true;
				return l;
			});
			await new Promise((r) => setTimeout(r, 45));
			expect(secondBuildStarted).toBe(false);

			now += MIN;
			const newBuild2 = await p2;
			expect(secondBuildStarted).toBe(true);

			// At level 4 (critical): running builds continue immediately, while a new build waits.
			pressure = 4;
			const runningAtCritical = await acquireMuseSlot(cfg);
			expect(runningAtCritical.pool).toBe('ember');
			await runningAtCritical.release();

			let criticalNewStarted = false;
			const p3 = acquireMuseSlot(cfg, { isBuildStart: true }).then((l) => {
				criticalNewStarted = true;
				return l;
			});
			await new Promise((r) => setTimeout(r, 45));
			expect(criticalNewStarted).toBe(false);

			pressure = 0;
			const newBuild3 = await p3;
			expect(criticalNewStarted).toBe(true);
			await newBuild1.release();
			await newBuild2.release();
			await newBuild3.release();
		});
	});

	it('supports mixed old + new builds sharing state.json without losing a slot or exceeding 4', async () => {
		await withTempDir('limiter-mixed-', async (dir) => {
			let now = T0;
			const stateDir = join(dir, 'state');
			mkdirSync(stateDir, { recursive: true });
			// Old-version state.json: 2 active slots without `pool`, no `lastErrorWaveAt` / `lastStartAt`, effectiveLimit 3.
			writeFileSync(
				join(stateDir, 'state.json'),
				JSON.stringify({
					effectiveLimit: 3,
					pauseUntil: 0,
					nextBackoffMs: 30_000,
					lastRateLimitAt: 0,
					lastRecoveryAt: 0,
					providerHealth: 'healthy',
					downSince: 0,
					nextProbeAt: 0,
					probeSlotId: null,
					recoveredAt: 0,
					slots: [
						{ id: 'old-1', pid: process.pid, startedAt: now, maxAgeMs: 60_000 },
						{ id: 'old-2', pid: process.pid, startedAt: now, maxAgeMs: 60_000 }
					]
				})
			);
			const cfg = {
				stateDir,
				initialConcurrency: 3,
				maxConcurrency: 4,
				totalMaxConcurrency: 4,
				pollMs: 15,
				now: () => now,
				readMemoryPressure: () => 2
			};

			// New build sees 2 old Ember slots -> acquires 3rd Ember slot, then 4th overflows to Hydrogen.
			const new3 = await acquireMuseSlot(cfg, {
				isBuildStart: true,
				allowHydrogenOverflow: true,
				geminiQuotaCheck: async () => ({ allowed: true, reason: 'ok' })
			});
			expect(new3.pool).toBe('ember');
			const new4 = await acquireMuseSlot(cfg, {
				allowHydrogenOverflow: true,
				geminiQuotaCheck: async () => ({ allowed: true, reason: 'ok' })
			});
			expect(new4.pool).toBe('hydrogen');
			expect((await inspectMuseLimiter(cfg)).slots).toHaveLength(4);

			// 5th build must wait (total cap 4 never exceeded).
			let fifthStarted = false;
			const p5 = acquireMuseSlot(cfg).then((l) => {
				fifthStarted = true;
				return l;
			});
			await new Promise((r) => setTimeout(r, 45));
			expect(fifthStarted).toBe(false);

			// Simulate old build releasing `old-1` and rewriting state.json in OLD schema (drops lastStartAt/lastErrorWaveAt).
			const beforeOldRelease = await inspectMuseLimiter(cfg);
			writeFileSync(
				join(stateDir, 'state.json'),
				JSON.stringify({
					effectiveLimit: 3,
					pauseUntil: 0,
					nextBackoffMs: 30_000,
					lastRateLimitAt: 0,
					lastRecoveryAt: 0,
					providerHealth: 'healthy',
					downSince: 0,
					nextProbeAt: 0,
					probeSlotId: null,
					recoveredAt: 0,
					slots: beforeOldRelease.slots.filter((s) => s.id !== 'old-1')
				})
			);

			// 5th (running) build takes the freed 4th slot; all other 3 slots (old-2, new3, new4) remain intact!
			const fifth = await p5;
			expect(fifthStarted).toBe(true);
			const after = await inspectMuseLimiter(cfg);
			expect(after.slots.map((s) => s.id)).toContain('old-2');
			expect(after.slots.map((s) => s.id)).toContain(new3.slotId);
			expect(after.slots.map((s) => s.id)).toContain(new4.slotId);
			expect(after.slots).toHaveLength(4);

			await new3.release();
			await new4.release();
			await fifth.release();
			// Even after old build stripped lastStartAt from state.json, last-start.json preserves level-2 start spacing.
			let blockedNewStart = false;
			const pStart = acquireMuseSlot(cfg, { isBuildStart: true }).then((l) => {
				blockedNewStart = true;
				return l;
			});
			await new Promise((r) => setTimeout(r, 45));
			expect(blockedNewStart).toBe(false);
			now += MIN;
			const started = await pStart;
			expect(blockedNewStart).toBe(true);
			await started.release();
		});
	});

	it('prevents two concurrent callers from taking the same place', async () => {
		await withTempDir('limiter-race-', async (dir) => {
			const cfg = {
				stateDir: join(dir, 'state'),
				initialConcurrency: 1,
				maxConcurrency: 1,
				totalMaxConcurrency: 1,
				pollMs: 10,
				now: () => T0,
				readMemoryPressure: () => 0
			};
			let active = 0;
			let peak = 0;
			const runOne = async () => {
				const lease = await acquireMuseSlot(cfg);
				active += 1;
				if (active > peak) peak = active;
				await new Promise((r) => setTimeout(r, 25));
				active -= 1;
				await lease.release();
			};
			await Promise.all([runOne(), runOne(), runOne()]);
			expect(peak).toBe(1);
			expect((await inspectMuseLimiter(cfg)).slots).toHaveLength(0);
		});
	});
});
