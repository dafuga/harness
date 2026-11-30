// @harness-uid u_uvlo4kfwwf
// @harness-uid u_w3n8r5ctby
import { randomUUID } from 'node:crypto';
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { HomeSubscription } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { createClaudeQuotaSource } from './claudeQuotaSource';
import { createCodexQuotaSource } from './codexQuotaSource';
import type { QuotaSource } from './codexQuotaSource.types';
import { createGeminiQuotaSource } from './geminiQuotaSource';

/** The subscriptions this Mac can read for itself, with no connect step. */
export function liveQuotaSources(): QuotaSource[] {
	return [createClaudeQuotaSource(), createCodexQuotaSource(), createGeminiQuotaSource()].map(
		(source) => async (now) => {
			const subscription = await source(now);
			if (subscription?.limits.length) {
				const { provider, limits } = subscription;
				const relevant =
					provider === 'gemini' ? limits.filter(({ id }) => !id.endsWith('-claude-gpt')) : limits;
				await publishQuotaPressure(
					provider,
					now,
					Math.min(...relevant.map(({ left }) => left))
				).catch(() => {});
			}
			return subscription;
		}
	);
}

/** Tracker placement needs a reading under ten minutes old, even when nobody has Home open. */
export function startQuotaRefresh(
	sources: QuotaSource[] = liveQuotaSources(),
	onReadings?: (readings: HomeSubscription[]) => void
): () => void {
	const busy = new Set<QuotaSource>();
	const latest = new Map<string, HomeSubscription>();
	const read = async (source: QuotaSource) => {
		if (busy.has(source)) return;
		busy.add(source);
		try {
			const reading = await source(Date.now()).catch(() => null);
			if (reading && onReadings) {
				latest.set(reading.id, reading);
				onReadings([...latest.values()]);
			}
		} finally {
			busy.delete(source);
		}
	};
	const refresh = () => sources.forEach((source) => void read(source));
	refresh();
	const timer = setInterval(refresh, 5 * 60_000);
	timer.unref?.();
	return () => clearInterval(timer);
}

/** Tracker consumes the same local quota observation without exporting the account identity. */
async function publishQuotaPressure(provider: string, at: number, percent: number) {
	const directory = join(homedir(), '.cache', 'harness', 'tracker-quota');
	await mkdir(directory, { recursive: true, mode: 0o700 });
	const temp = join(directory, `${provider}-${randomUUID()}.tmp`);
	try {
		await writeFile(temp, JSON.stringify([at, percent]), { mode: 0o600, flag: 'wx' });
		await rename(temp, join(directory, `${provider}.json`));
	} finally {
		await unlink(temp).catch(() => {});
	}
}
