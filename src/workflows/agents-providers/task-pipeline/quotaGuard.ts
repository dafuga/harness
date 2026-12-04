// @harness-uid u_ieykaunb5j
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { PipelineQuotaReading, PipelineRung, QuotaGateDecision } from './taskPipeline.types';

const execFileAsync = promisify(execFile);

export const DEFAULT_QUOTA_STOP_PERCENT = 97;

export function evaluateQuotaGate(
	reading: PipelineQuotaReading,
	stopPercent: number = DEFAULT_QUOTA_STOP_PERCENT
): QuotaGateDecision {
	if (reading.held) {
		const suffix = reading.resetsAt ? ` (resets ${reading.resetsAt})` : '';
		const detail = reading.reason ?? `${reading.provider} quota hold active`;
		return { allowed: false, reason: `${detail}${suffix} [${reading.source}]`, reading };
	}
	if (reading.weeklyUsedPercent === null) {
		return {
			allowed: false,
			reason: `${reading.provider} weekly quota reading unavailable [${reading.source}]`,
			reading
		};
	}
	if (reading.weeklyUsedPercent >= stopPercent) {
		const suffix = reading.resetsAt ? `, resets ${reading.resetsAt}` : '';
		const reason = `${reading.provider} weekly quota at ${reading.weeklyUsedPercent}% >= ${stopPercent}% stop${suffix} [${reading.source}]`;
		return { allowed: false, reason, reading };
	}
	return { allowed: true, reason: null, reading };
}

export async function readLiveQuota(
	provider: PipelineRung['provider'],
	cwd: string
): Promise<PipelineQuotaReading> {
	try {
		const { stdout } = await execFileAsync('tracker', ['autolaunch', 'status', '--json'], {
			cwd,
			timeout: 15_000,
			maxBuffer: 2 * 1024 * 1024
		});
		return parseTrackerQuotaStatus(provider, stdout);
	} catch {
		return { provider, weeklyUsedPercent: null, source: 'tracker-unavailable' };
	}
}

export function parseTrackerQuotaStatus(
	provider: PipelineRung['provider'],
	stdout: string
): PipelineQuotaReading {
	try {
		const data = JSON.parse(stdout) as Record<string, unknown>;
		const holds = data.quota_holds as Record<string, unknown> | undefined;
		if (holds?.[provider]) {
			return {
				provider,
				weeklyUsedPercent: 100,
				source: 'tracker-quota-hold',
				held: true,
				reason: `${provider} quota hold recorded by Tracker`
			};
		}
		const usage = readWeeklyPercent(data, provider);
		return {
			provider,
			weeklyUsedPercent: usage.percent,
			resetsAt: usage.resetsAt,
			source: usage.percent === null ? 'tracker-status-no-reading' : 'tracker-quota-usage'
		};
	} catch {
		return { provider, weeklyUsedPercent: null, source: 'tracker-parse-error' };
	}
}

function readWeeklyPercent(
	data: Record<string, unknown>,
	provider: string
): { percent: number | null; resetsAt?: string } {
	const quota = data.quota_usage as Record<string, Record<string, unknown>> | undefined;
	const entry = quota?.[provider];
	if (!entry) return { percent: null };
	const raw = entry.weekly_used_percent ?? entry.weeklyUsedPercent;
	const resetsAt = typeof entry.resets_at === 'string' ? entry.resets_at : undefined;
	const currentWindow = !resetsAt || Date.parse(resetsAt) > Date.now();
	const percent = currentWindow && typeof raw === 'number' && raw >= 0 && raw <= 100 ? raw : null;
	return { percent, resetsAt };
}
