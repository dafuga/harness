// @harness-uid u_b3ufumwnee
import { z } from 'zod';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { extractItemPrUrls } from './trackerAutoCheck';
import { deriveLocalMaps } from './trackerMapWatchdog';
import type { TrackerHostEffects } from './nativeTrackerHostEffects.types';
import { trackerGithubRequest } from './trackerGithubCli';
import type {
	TrackerPullWatchSource,
	TrackerWatchedMap,
	TrackerWatchedPull
} from './trackerPullWatchdog.types';

const ghPullSchema = z.array(
	z.object({
		number: z.int().positive(),
		title: z.string(),
		body: z.string().nullish(),
		headRefName: z.string().optional(),
		headRefOid: z.string().optional(),
		updatedAt: z.string(),
		url: z.string(),
		isDraft: z.boolean().optional()
	})
);

const ghMapIssueSchema = z.array(
	z.object({
		number: z.int().positive(),
		title: z.string(),
		body: z.string().nullish(),
		state: z.string().optional()
	})
);

type RepoBinding = { slug: string; gh: { executable: string; configDirectory: string } };

/** Read open PRs from source or derive them from open items. */
export async function readOpenPulls(
	reader: TrackerPullWatchSource | undefined,
	rows: readonly TrackerItem[],
	isOpenTask: (item: TrackerItem) => boolean,
	signal: AbortSignal
): Promise<TrackerWatchedPull[]> {
	const fetched = reader?.readPulls
		? await reader.readPulls(signal).catch(() => [] as readonly TrackerWatchedPull[])
		: [];
	const open = fetched.filter((pr) => !pr.state || pr.state === 'open');
	return reader?.readPulls ? open : fallbackItemPulls(rows, isOpenTask);
}

/** Read watched maps from source or derive local maps. */
export async function readWatchedMaps(
	reader: TrackerPullWatchSource | undefined,
	rows: readonly TrackerItem[],
	signal: AbortSignal
): Promise<TrackerWatchedMap[]> {
	if (reader?.readMaps)
		return [...(await reader.readMaps(signal).catch(() => [] as readonly TrackerWatchedMap[]))];
	return deriveLocalMaps(rows);
}

function fallbackItemPulls(
	rows: readonly TrackerItem[],
	isOpenTask: (item: TrackerItem) => boolean
): TrackerWatchedPull[] {
	const pulls: TrackerWatchedPull[] = [];
	const seen = new Set<string>();
	for (const item of rows) {
		if (!isOpenTask(item)) continue;
		for (const url of extractItemPrUrls(item)) {
			const parsed = /github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/i.exec(url);
			if (!parsed) continue;
			const key = `${parsed[1].toLowerCase()}#${Number(parsed[2])}`;
			if (seen.has(key)) continue;
			seen.add(key);
			pulls.push({
				repo: parsed[1].toLowerCase(),
				number: Number(parsed[2]),
				url,
				title: item.title ?? key,
				updatedAt: item.updated_at ?? item.created_at ?? new Date(0).toISOString(),
				state: 'open'
			});
		}
	}
	return pulls;
}

/** Build a GitHub CLI reader for open PRs and Wayfinder maps across configured repositories. */
export function defaultGithubPullWatch(
	hostEffects?: Pick<TrackerHostEffects, 'launch' | 'adapter'>,
	pollIntervalMs: number = 5 * 60_000
): TrackerPullWatchSource | undefined {
	const bindings = repoBindings(hostEffects);
	if (!bindings.length) return undefined;
	return {
		pollIntervalMs,
		readPulls: (signal) => readAllPulls(bindings, signal),
		readMaps: (signal) => readAllMaps(bindings, signal)
	};
}

function repoBindings(hostEffects?: Pick<TrackerHostEffects, 'launch' | 'adapter'>): RepoBinding[] {
	const adapterGh =
		hostEffects?.adapter && 'github' in hostEffects.adapter
			? hostEffects.adapter.github
			: undefined;
	return Object.values(hostEffects?.launch?.repositories ?? {}).flatMap((entry) => {
		const gh = entry.github ?? adapterGh;
		const slug = /github\.com[:/]([a-z0-9_.-]+\/[a-z0-9_.-]+)/i.exec(entry.repo)?.[1];
		return gh && slug ? [{ slug: slug.replace(/\.git$/i, ''), gh }] : [];
	});
}

async function readAllPulls(bindings: readonly RepoBinding[], signal: AbortSignal) {
	const all: TrackerWatchedPull[] = [];
	for (const { slug, gh } of bindings) {
		const res = await trackerGithubRequest(gh)(
			[
				'pr',
				'list',
				'--repo',
				`github.com/${slug}`,
				'--state',
				'open',
				'--limit',
				'200',
				'--json',
				'number,title,body,headRefName,headRefOid,updatedAt,url,isDraft'
			],
			signal
		);
		if (res.code !== 0) continue;
		for (const pr of ghPullSchema.parse(JSON.parse(res.stdout))) {
			all.push({ ...pr, repo: slug, body: pr.body ?? undefined, state: 'open' });
		}
	}
	return all;
}

async function readAllMaps(bindings: readonly RepoBinding[], signal: AbortSignal) {
	const all: TrackerWatchedMap[] = [];
	for (const binding of bindings) all.push(...(await readRepoMaps(binding, signal)));
	return all;
}

function buildMapMetric(
	slug: string,
	map: { number: number; title: string },
	tasks: ReadonlyArray<{ number: number; title: string; body?: string | null; state?: string }>
): TrackerWatchedMap[] {
	const pattern = new RegExp(`\\b(?:part\\s+of|map)\\b[^\\n]*#${map.number}\\b`, 'i');
	const children = tasks.filter((t) => pattern.test(`${t.title}\n${t.body ?? ''}`));
	if (!children.length) return [];
	const closed = children.filter((t) => t.state?.toLowerCase() === 'closed').length;
	return [
		{
			id: `${slug}#${map.number}`,
			repo: slug,
			number: map.number,
			title: map.title,
			percent: Math.round((closed / children.length) * 100)
		}
	];
}

async function readRepoMaps(
	{ slug, gh }: RepoBinding,
	signal: AbortSignal
): Promise<TrackerWatchedMap[]> {
	const request = trackerGithubRequest(gh);
	const fields = 'number,title,body,state';
	const mapRes = await request(
		[
			'issue',
			'list',
			'--repo',
			`github.com/${slug}`,
			'--label',
			'wayfinder:map',
			'--state',
			'open',
			'--limit',
			'50',
			'--json',
			fields
		],
		signal
	);
	if (mapRes.code !== 0) return [];
	const maps = ghMapIssueSchema.parse(JSON.parse(mapRes.stdout));
	if (!maps.length) return [];
	const taskRes = await request(
		[
			'issue',
			'list',
			'--repo',
			`github.com/${slug}`,
			'--label',
			'wayfinder:task',
			'--state',
			'all',
			'--limit',
			'500',
			'--json',
			fields
		],
		signal
	);
	const tasks = taskRes.code === 0 ? ghMapIssueSchema.parse(JSON.parse(taskRes.stdout)) : [];
	return maps.flatMap((map) => buildMapMetric(slug, map, tasks));
}
