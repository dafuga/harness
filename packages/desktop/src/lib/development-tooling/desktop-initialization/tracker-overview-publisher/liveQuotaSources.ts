// @harness-uid u_uvlo4kfwwf
// @harness-uid u_w3n8r5ctby
import { randomUUID } from 'node:crypto';
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClaudeQuotaSource } from './claudeQuotaSource';
import { createCodexQuotaSource } from './codexQuotaSource';
import type { QuotaSource } from './codexQuotaSource.types';
import { createGeminiQuotaSource } from './geminiQuotaSource';

/** The subscriptions this Mac can read for itself, with no connect step. */
export function liveQuotaSources(): QuotaSource[] {
	return [createClaudeQuotaSource(), createCodexQuotaSource(), createGeminiQuotaSource()].map(
		(source) => async (now) => {
			const subscription = await source(now);
			if (subscription?.limits.length) await publishQuotaSubscription(now, subscription);
			return subscription;
		}
	);
}

async function publishQuotaSubscription(
	now: number,
	subscription: NonNullable<Awaited<ReturnType<QuotaSource>>>
) {
	const { provider, limits } = subscription;
	const relevant =
		provider === 'gemini' ? limits.filter(({ id }) => !id.endsWith('-claude-gpt')) : limits;
	await publishQuotaPressure(provider, now, Math.min(...relevant.map(({ left }) => left))).catch(
		() => {}
	);
	if (provider === 'codex') {
		const worst = [...limits].sort((a, b) => a.left - b.left)[0];
		await publishCodexRateLimits(now, {
			usedPercent: Math.min(100, Math.max(0, 100 - worst.left)),
			creditsBalance: subscription.credits,
			resetsAt: worst.resetsAt
		}).catch(() => {});
		return;
	}
	if (provider !== 'gemini') return;
	const weekly = limits.find(({ id }) => id === 'weekly-claude-gpt');
	const session = limits.find(({ id }) => id === 'session-claude-gpt');
	if (weekly && session)
		await publishQuotaPressure(
			'antigravity-claude-gpt',
			now,
			Math.min(weekly.left, session.left)
		).catch(() => {});
	await publishGeminiRateLimits(now, {
		plan: subscription.plan,
		readAt: subscription.readAt,
		limits
	}).catch(() => {});
}

/** Tracker placement needs a reading under ten minutes old, even when nobody has Home open. */
export function startQuotaRefresh(sources: QuotaSource[] = liveQuotaSources()): () => void {
	const busy = new Set<QuotaSource>();
	const read = async (source: QuotaSource) => {
		if (busy.has(source)) return;
		busy.add(source);
		await source(Date.now())
			.catch(() => null)
			.finally(() => busy.delete(source));
	};
	const refresh = () => sources.forEach((source) => void read(source));
	refresh();
	const timer = setInterval(refresh, 5 * 60_000);
	timer.unref?.();
	return () => clearInterval(timer);
}

/** Tracker consumes the same local quota observation without exporting the account identity. */
async function publishQuotaPressure(provider: string, at: number, percent: number) {
	await writeQuotaCacheFile(`${provider}.json`, [at, percent]);
}

async function publishCodexRateLimits(
	at: number,
	snapshot: { usedPercent: number; creditsBalance: string | null; resetsAt: string | null }
) {
	await writeQuotaCacheFile('codex-rate-limits.json', { at, ...snapshot });
}

async function publishGeminiRateLimits(
	at: number,
	snapshot: {
		plan: string | null;
		readAt: string;
		limits: readonly { id: string; label: string; left: number; resetsAt: string | null }[];
	}
) {
	await writeQuotaCacheFile('gemini-rate-limits.json', { at, ...snapshot });
}

async function writeQuotaCacheFile(filename: string, payload: unknown) {
	const directory = join(homedir(), '.cache', 'harness', 'tracker-quota');
	await mkdir(directory, { recursive: true, mode: 0o700 });
	const temp = join(directory, `${filename}-${randomUUID()}.tmp`);
	try {
		await writeFile(temp, JSON.stringify(payload), { mode: 0o600, flag: 'wx' });
		await rename(temp, join(directory, filename));
	} finally {
		await unlink(temp).catch(() => {});
	}
}
