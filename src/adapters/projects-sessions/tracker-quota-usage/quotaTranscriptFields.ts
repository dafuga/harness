// @harness-uid u_ppypctuk2e
import { createHash } from 'node:crypto';
import type { QuotaJsonRow, QuotaJsonValue } from './quotaTranscriptFields.types';

export function quotaObject(value: QuotaJsonValue): QuotaJsonRow {
	return value && typeof value === 'object' && !Array.isArray(value) ? (value as QuotaJsonRow) : {};
}

export function quotaLine(line: string): QuotaJsonRow {
	try {
		return quotaObject(JSON.parse(line));
	} catch {
		return {};
	}
}

export function quotaTimestamp(value: QuotaJsonValue): number {
	return typeof value === 'string' ? Date.parse(value) : NaN;
}

export function quotaCount(value: QuotaJsonValue): number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function quotaSession(provider: string, value: string) {
	return createHash('sha256').update(provider).update(':').update(value).digest('hex').slice(0, 24);
}

export function quotaAttempt(cwd: QuotaJsonValue) {
	if (typeof cwd !== 'string') return undefined;
	return /(?:^|[/\\-])(?:attempts|managed)[/\\-]([a-f0-9]{64})(?:[/\\-](?:worktree|brief\.md))(?:[/\\-\s"']|$)/.exec(
		cwd
	)?.[1];
}
