import { createHash } from 'node:crypto';

export function quotaObject(value: unknown): Record<string, unknown> {
	return value && typeof value === 'object' && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

export function quotaLine(line: string): Record<string, unknown> {
	try {
		return quotaObject(JSON.parse(line));
	} catch {
		return {};
	}
}

export function quotaTimestamp(value: unknown): number {
	return typeof value === 'string' ? Date.parse(value) : NaN;
}

export function quotaCount(value: unknown): number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function quotaSession(provider: string, value: string) {
	return createHash('sha256').update(provider).update(':').update(value).digest('hex').slice(0, 24);
}

export function quotaAttempt(cwd: unknown) {
	if (typeof cwd !== 'string') return undefined;
	return /(?:^|[/\\-])attempts[/\\-]([a-f0-9]{64})(?:[/\\-]worktree)(?:[/\\-]|$)/.exec(cwd)?.[1];
}
