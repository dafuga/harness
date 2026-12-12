// @harness-uid u_dtxjvsjhjy
import { z } from 'zod';
import type { XPost } from '../../../core/agents-providers/xDigest.types';
import { XFeedError } from './XFeedError';
import { readState, withFeedLock, writeState } from './xFeedState';
import type { XFeedReadableSource, XFeedServiceOptions, XFeedStop } from './xFeed.types';

const minute = 60_000;
const stop = z.enum(['signed-out', 'site-check', 'rate-limited']);
const guard = z.object({ until: z.number().int(), code: stop.optional() });
const count = z.union([z.number().nonnegative(), z.literal('not recorded')]);
const post = z
	.object({
		id: z.string().regex(/^\d{1,25}$/u),
		author: z.string().regex(/^[A-Za-z0-9_]{1,15}$/u),
		name: z.string(),
		text: z.string(),
		time: z.union([z.iso.datetime(), z.literal('not recorded')]),
		link: z.string(),
		counts: z.object({ likes: count, reposts: count, replies: count })
	})
	.refine((row) => row.link === 'https://x.com/' + row.author + '/status/' + row.id);
const snapshot = z.object({ at: z.number().int(), posts: z.array(post).max(40) });
const cache = z.partialRecord(z.enum(['following', 'forYou', 'mentions']), snapshot);

function blocked(code: XFeedStop): XFeedError {
	return new XFeedError(code, 'X feed blocked (' + code + '). Reads paused for safety.');
}

function cooling(directory: string, now: number): boolean {
	const raw = readState(directory, 'guard.json');
	if (raw === undefined) return false;
	const state = guard.safeParse(raw);
	if (!state.success) throw new XFeedError('unavailable', 'X feed safety state is unreadable.');
	if (now >= state.data.until) return false;
	if (state.data.code) throw blocked(state.data.code);
	return true;
}

/** Share one private pass, including its safety state, across all authorized readers. */
export class XFeedCacheService {
	constructor(
		private readonly options: XFeedServiceOptions,
		private readonly now: () => Date
	) {}

	async read(
		sources: readonly XFeedReadableSource[],
		fresh: boolean,
		load: (source: XFeedReadableSource) => Promise<XPost[]>,
		assertCurrent?: () => void
	): Promise<{ groups: XPost[][]; cached: boolean; fetchedAt: string }> {
		return withFeedLock(this.options.stateDir, async (directory) => {
			assertCurrent?.();
			const now = this.now().getTime();
			const cooldown = cooling(directory, now);
			const records = cache.safeParse(readState(directory, 'cache.json')).data ?? {};
			const hits = sources.flatMap((source) => records[source as keyof typeof records] ?? []);
			if (
				hits.length === sources.length &&
				hits.every((hit) => hit.at <= now && now - hit.at < 20 * minute) &&
				(!fresh || cooldown)
			) {
				return {
					groups: hits.map((hit) => hit.posts),
					cached: true,
					fetchedAt: new Date(Math.min(...hits.map((hit) => hit.at))).toISOString()
				};
			}
			if (cooldown) throw new XFeedError('cooldown', 'X feed refresh is cooling down.');
			const groups = await this.refresh(directory, sources, load, assertCurrent);
			const at = this.now().getTime();
			const updates = sources.map((source, index) => [source, { at, posts: groups[index] }]);
			writeState(directory, 'cache.json', { ...records, ...Object.fromEntries(updates) });
			return { groups, cached: false, fetchedAt: new Date(at).toISOString() };
		});
	}

	private async refresh(
		directory: string,
		sources: readonly XFeedReadableSource[],
		load: (source: XFeedReadableSource) => Promise<XPost[]>,
		assertCurrent?: () => void
	) {
		// Reserve before any provider work. If interrupted, fail closed for the longer window.
		writeState(directory, 'guard.json', { until: this.now().getTime() + 60 * minute });
		const groups: XPost[][] = [];
		for (const source of sources) {
			assertCurrent?.();
			try {
				groups.push(await load(source));
			} catch (error) {
				const code = z.object({ code: stop }).safeParse(error).data?.code;
				if (code) {
					writeState(directory, 'guard.json', { until: this.now().getTime() + 60 * minute, code });
					await this.notify(code);
					throw blocked(code);
				}
				writeState(directory, 'guard.json', { until: this.now().getTime() + 15 * minute });
				if (error instanceof XFeedError && error.code === 'malformed')
					throw new XFeedError('malformed', 'X returned an unreadable feed.');
				throw new XFeedError('unavailable', 'X feed is unavailable.');
			}
		}
		writeState(directory, 'guard.json', { until: this.now().getTime() + 15 * minute });
		return groups;
	}

	private async notify(code: XFeedStop): Promise<void> {
		try {
			await this.options.alert?.(code);
		} catch {
			// Alert transport failures cannot replace the sanitized stop.
		}
	}
}
