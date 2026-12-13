import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { GeminiQuotaCheckResult } from './factoryRun.types';

const stop = (reason: string) => ({ allowed: false, reason });
const format =
	/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) (WET|WEST|UTC) Gemini Models\tWeekly Limit Remaining\t(\d{1,3})%\t[^\t]+ Gemini Models\tFive Hour Limit Remaining\t(\d{1,3})%(?:\t|$)/;

const MAX_QUOTA_AGE_MS = 10 * 60_000;

function readQuotaLog(env?: Record<string, string | undefined>): string | null {
	const dir = env?.HOME ?? homedir();
	try {
		return readFileSync(join(dir, 'chief-of-staff', 'state', 'quota-log.txt'), 'utf8');
	} catch {
		return null;
	}
}

function parseQuotaReading(raw: string): {
	timestamp: string;
	weeklyPercent: number;
	fiveHourPercent: number;
} | null {
	const line = raw
		.split(/\r?\n/)
		.reverse()
		.find((value) => value.includes('Gemini Models'));
	const data = line?.match(format);
	if (!data || /unverified|unavailable|stale/i.test(line ?? '')) return null;
	const [, day, time, zone, weekly, hours] = data;
	const weeklyPercent = Number(weekly);
	const fiveHourPercent = Number(hours);
	if (weeklyPercent > 100 || fiveHourPercent > 100) return null;
	return {
		timestamp: day + 'T' + time + ':00' + (zone === 'WEST' ? '+01:00' : 'Z'),
		weeklyPercent,
		fiveHourPercent
	};
}

function isQuotaStale(timestamp: string, nowMs?: number, maxAgeMs?: number): boolean {
	const age = (nowMs ?? Date.now()) - Date.parse(timestamp);
	const limit = Math.min(MAX_QUOTA_AGE_MS, maxAgeMs ?? Infinity);
	return !Number.isFinite(age) || age < 0 || age > limit;
}

/** The CoS log gives remaining percentages. Never authorize from a token counter or an older good line. */
export function checkGeminiQuota(options?: {
	env?: Record<string, string | undefined>;
	nowMs?: number;
	maxAgeMs?: number;
}): GeminiQuotaCheckResult {
	const raw = readQuotaLog(options?.env);
	if (raw === null) return stop('quota-log-missing');
	const reading = parseQuotaReading(raw);
	if (!reading) return stop('quota-unverified');
	if (isQuotaStale(reading.timestamp, options?.nowMs, options?.maxAgeMs)) {
		return stop('quota-stale');
	}
	if (reading.weeklyPercent <= 87) return stop('quota-weekly-stop');
	if (reading.fiveHourPercent < 40) return stop('quota-five-hour-stop');
	return { allowed: true, ...reading, reason: 'ok' };
}
