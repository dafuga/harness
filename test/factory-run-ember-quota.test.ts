import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { resolvePlanModelLadder } from '../src/commands/development-tooling/factory-command/factoryPlanContracts';
import {
	checkFreshGeminiQuota,
	checkGeminiQuota
} from '../src/commands/development-tooling/factory-command/factoryRunQuota';

const tempDirs: string[] = [];

afterEach(() => {
	while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

function writeQuotaLog(homeDir: string, content: string): Record<string, string> {
	const stateDir = join(homeDir, 'chief-of-staff', 'state');
	mkdirSync(stateDir, { recursive: true });
	writeFileSync(join(stateDir, 'quota-log.txt'), content, 'utf8');
	return { HOME: homeDir };
}

function reading(ts: string, weekly: number, fiveHour: number) {
	return (
		ts.slice(0, 16).replace('T', ' ') +
		' WET Gemini Models\tWeekly Limit Remaining\t' +
		weekly +
		'%\t2026-12-19T21:47:13Z Gemini Models\tFive Hour Limit Remaining\t' +
		fiveHour +
		'%\t2026-12-13T19:26:28Z'
	);
}

it('enforces fail-closed Gemini quota check: weekly used <87, 5h remaining >=40, no stale/unverified/missing quota', () => {
	const now = Date.now();
	const fresh = new Date(now - 5 * 60_000).toISOString();
	const stale = new Date(now - 2 * 60 * 60_000).toISOString();

	const missingHome = mkdtempSync(join(tmpdir(), 'quota-missing-'));
	tempDirs.push(missingHome);
	expect(checkGeminiQuota({ env: { HOME: missingHome }, nowMs: now }).allowed).toBe(false);

	const checkLine = (line: string) => {
		const dir = mkdtempSync(join(tmpdir(), 'quota-case-'));
		tempDirs.push(dir);
		const env = writeQuotaLog(dir, line);
		return checkGeminiQuota({ env, nowMs: now });
	};

	expect(checkLine('')).toMatchObject({ allowed: false });
	expect(checkLine(reading(fresh, 13, 90)).allowed).toBe(false);
	expect(checkLine(reading(fresh, 95, 39)).allowed).toBe(false);
	expect(checkLine(reading(stale, 95, 90)).allowed).toBe(false);
	expect(checkLine(reading(fresh, 95, 90) + '\n' + reading(fresh, 13, 95)).allowed).toBe(false);
	expect(checkLine(reading(fresh, 14, 40) + '\nTOKENS').allowed).toBe(true);
	expect(checkLine(reading(fresh, 66, 95)).allowed).toBe(true);
	expect(checkLine(reading(fresh, 101, 50)).allowed).toBe(false);
	expect(checkLine(reading(fresh, 95, 95) + ' unverified').allowed).toBe(false);
});

it('routes CLI model ladder with maxModel=gemini-4-hydrogen and filters disabled providers', () => {
	expect(resolvePlanModelLadder({ maxModel: 'gemini-4-hydrogen' })).toEqual([
		{ model: 'muse-ember-1.1', effort: 'medium' }
	]);
	expect(resolvePlanModelLadder({ disabledProviders: ['claude'] })).toEqual([
		{ model: 'muse-ember-1.1', effort: 'medium' }
	]);
});

it('refreshes stale quota reading before fallback decision: fresh ok allows fallback, fresh low blocks, refresh failure blocks with clear reason', async () => {
	const now = Date.now();
	const stale = new Date(now - 25 * 60_000).toISOString();
	const fresh = new Date(now - 60_000).toISOString();

	// 1. Stale + refresh writes fresh passing reading -> allowed
	const dirOk = mkdtempSync(join(tmpdir(), 'quota-refresh-ok-'));
	tempDirs.push(dirOk);
	const envOk = writeQuotaLog(dirOk, reading(stale, 95, 90));
	expect(checkGeminiQuota({ env: envOk, nowMs: now })).toMatchObject({ allowed: false, reason: 'quota-stale' });
	const resOk = await checkFreshGeminiQuota({
		env: envOk,
		nowMs: now,
		refresh: () => {
			writeQuotaLog(dirOk, reading(stale, 95, 90) + '\n' + reading(fresh, 91, 82));
		}
	});
	expect(resOk).toMatchObject({ allowed: true, reason: 'ok', weeklyPercent: 91, fiveHourPercent: 82 });

	// 2. Stale + refresh writes fresh reading below weekly threshold -> blocked with quota-weekly-stop
	const dirLow = mkdtempSync(join(tmpdir(), 'quota-refresh-low-'));
	tempDirs.push(dirLow);
	const envLow = writeQuotaLog(dirLow, reading(stale, 95, 90));
	const resLow = await checkFreshGeminiQuota({
		env: envLow,
		nowMs: now,
		refresh: () => {
			writeQuotaLog(dirLow, reading(fresh, 9, 82));
		}
	});
	expect(resLow).toMatchObject({ allowed: false, reason: 'quota-weekly-stop' });

	// 3. Stale + refresh fails -> blocked with clear quota-refresh-failed reason
	const dirFail = mkdtempSync(join(tmpdir(), 'quota-refresh-fail-'));
	tempDirs.push(dirFail);
	const envFail = writeQuotaLog(dirFail, reading(stale, 95, 90));
	const resFail = await checkFreshGeminiQuota({
		env: envFail,
		nowMs: now,
		refresh: () => {
			throw new Error('agy usage timed out');
		}
	});
	expect(resFail.allowed).toBe(false);
	expect(resFail.reason).toContain('quota-refresh-failed');
	expect(resFail.reason).toContain('agy usage timed out');
});
