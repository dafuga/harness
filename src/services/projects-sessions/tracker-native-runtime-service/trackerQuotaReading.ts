// @harness-uid u_564zswye2f
import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { runTrackerHostCommand } from '../../../adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand';
import type { TrackerProvider } from '../../../utils/agents-providers/parseTrackerModelSpec.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

const freshness = 10 * 60_000;
const reading = z.tuple([z.int().nonnegative(), z.number().min(0).max(100)]);
export const antigravityClaudePool = 'antigravity-claude-gpt';
const agyQuotaMeta = 'tracker_antigravity_quota';
const agyReading = z.object({
	at: z.int().nonnegative(),
	sonnet: z.boolean(),
	/** Model ids from the last completed `agy models`, so launches need not list them again. */
	models: z.array(z.string().max(120)).max(200).optional(),
	gemini: z.number().min(0).max(100).nullable(),
	[antigravityClaudePool]: z.number().min(0).max(100).nullable()
});

/** Read only the locally published timestamp and percent, with no account information. */
export function trackerQuotaRemaining(
	provider: TrackerProvider | typeof antigravityClaudePool,
	now: number,
	directory: string = join(homedir(), '.cache', 'harness', 'tracker-quota')
): number | null {
	const path = join(directory, `${provider}.json`);
	try {
		const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
		try {
			const stat = fstatSync(fd);
			if (!stat.isFile() || stat.uid !== process.getuid?.() || stat.mode & 0o077 || stat.size > 160)
				return null;
			const [at, percent] = reading.parse(JSON.parse(readFileSync(fd, 'utf8')));
			const age = now - at;
			return age >= 0 && age < freshness ? percent : null;
		} finally {
			closeSync(fd);
		}
	} catch {
		return null;
	}
}

/** Both official usage windows must be readable. Disabled windows have no usable allowance. */
export function antigravityUsageRemaining(output: string, group: string): number | null {
	try {
		const { status, response } = JSON.parse(output);
		if (status !== 'SUCCESS' || typeof response !== 'string') return null;
		const rows = response.split('\n').map((line: string) => line.split('\t'));
		const limits = ['Weekly Limit Remaining', 'Five Hour Limit Remaining'].map((window) => {
			const rowsForWindow = rows.filter(
				([name, period]: string[]) => name === group && period === window
			);
			const value = rowsForWindow.length === 1 ? rowsForWindow[0][2] : '';
			if (value === 'disabled') return 0;
			return /^\d{1,3}(?:\.\d+)?%$/.test(value) ? Number(value.slice(0, -1)) : NaN;
		});
		return limits.every((limit) => limit >= 0 && limit <= 100) ? Math.min(...limits) : null;
	} catch {
		return null;
	}
}

/** The Hub's precise reading is preferred on a Mac. Headless hosts read the same provider windows. */
export function trackerAntigravityRemaining(
	store: Pick<TrackerPersistenceService, 'getMeta'>,
	pool: typeof antigravityClaudePool | 'gemini',
	now: number
): number | null {
	const published = trackerQuotaRemaining(pool, now);
	if (published !== null) return published;
	return freshAntigravitySample(store, now)?.[pool] ?? null;
}

export function trackerAntigravitySonnetAvailable(
	store: Pick<TrackerPersistenceService, 'getMeta'>,
	now: number
): boolean {
	return freshAntigravitySample(store, now)?.sonnet ?? true;
}

/** The fresh model listing, or undefined when the last listing failed or is stale. */
export function trackerAntigravityModels(
	store: Pick<TrackerPersistenceService, 'getMeta'>,
	now: number
): readonly string[] | undefined {
	return freshAntigravitySample(store, now)?.models;
}

function freshAntigravitySample(store: Pick<TrackerPersistenceService, 'getMeta'>, now: number) {
	const data = lastAntigravitySample(store);
	return data && now >= data.at && now - data.at < freshness ? data : undefined;
}

function lastAntigravitySample(store: Pick<TrackerPersistenceService, 'getMeta'>) {
	try {
		return agyReading.safeParse(JSON.parse(store.getMeta(agyQuotaMeta) ?? 'null')).data;
	} catch {
		return undefined;
	}
}

/** Poll only account usage, without opening a terminal session or sending a model prompt. */
export function trackerAntigravityQuotaRefresh(
	store: TrackerPersistenceService,
	agy: string | undefined,
	{ now, partnerRefilled }: { now: () => number; partnerRefilled: () => void }
) {
	let next = -Infinity;
	return async (signal: AbortSignal) => {
		const at = now();
		if (!agy || at < next) return;
		next = at + 60_000;
		const timeout = AbortSignal.any([signal, AbortSignal.timeout(8_000)]);
		const environment = { HOME: homedir(), PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin' };
		const read = (args: string[]) =>
			runTrackerHostCommand(agy, args, timeout, { environment }).catch(() => undefined);
		const [output, models] = await Promise.all([read(['usage', '--json']), read(['models'])]);
		signal.throwIfAborted();
		if (output?.code !== 0) return;
		const listed = models?.code === 0 ? agyModelIds(models.stdout) : undefined;
		const sample = {
			at,
			sonnet: listed !== undefined && hasSonnetModels(listed),
			...(listed && { models: listed.slice(0, 200) }),
			gemini: antigravityUsageRemaining(output.stdout, 'Gemini Models'),
			[antigravityClaudePool]: antigravityUsageRemaining(output.stdout, 'Claude and GPT models')
		};
		recordAntigravitySample(store, sample, partnerRefilled);
	};
}

function agyModelIds(stdout: string) {
	return stdout
		.split('\n')
		.map((line) => line.trim().split(/\s+/, 1)[0])
		.filter((id) => /^[\w.-]{1,120}$/.test(id));
}

function hasSonnetModels(listed: readonly string[]) {
	const ids = new Set(listed);
	return ['low', 'medium', 'high'].every((effort) => ids.has(`claude-sonnet-5-5-${effort}`));
}

function recordAntigravitySample(
	store: TrackerPersistenceService,
	sample: z.infer<typeof agyReading>,
	partnerRefilled: () => void
) {
	const previous = lastAntigravitySample(store);
	store.writeMeta({ [agyQuotaMeta]: JSON.stringify(sample) });
	if (previous?.[antigravityClaudePool] === 0 && (sample[antigravityClaudePool] ?? 0) > 0)
		partnerRefilled();
}
