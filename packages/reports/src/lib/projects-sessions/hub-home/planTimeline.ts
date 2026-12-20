import { z } from 'zod';
import { timelineVersion, timelinePlayer, type TimelineScene } from './TimelinesFactory';
import type { HomePlan } from './hubHome.types';

export function timelineLink(plan: HomePlan) {
	const artifacts = plan.planning?.artifacts;
	if (!artifacts) return null;
	for (const stage of ['build', 'design', 'detail', 'idea'] as const) {
		const artifact = artifacts[stage];
		if (!artifact) continue;
		const links = [
			...(artifact.links ?? []),
			...(artifact.pages ?? []).flatMap((page) => page.links ?? [])
		];
		let selected = null;
		for (const link of links) {
			if (link.kind === 'image' || !URL.canParse(link.url)) continue;
			const target = timelineAddress(link.url);
			if (!target) continue;
			if (selected && selected.path !== target.path) return null;
			selected = target;
		}
		if (selected) return selected;
	}
	return null;
}

function timelineAddress(address: string) {
	const url = new URL(address);
	if (
		url.origin !== globalThis.location?.origin ||
		address !== url.origin + url.pathname + url.search
	)
		return null;
	const revision = url.pathname.match(/^\/api\/timelines\/([a-f0-9]{64})$/)?.[1];
	const projectId = z.uuid().safeParse(url.searchParams.get('projectId')).data;
	const commit = url.searchParams.get('commit');
	if (
		url.protocol !== 'https:' ||
		url.username ||
		url.password ||
		!revision ||
		!projectId ||
		!commit ||
		!/^[a-f0-9]{40}$/.test(commit) ||
		url.searchParams.size !== 2
	)
		return null;
	return { revision, path: url.pathname + '?' + new URLSearchParams({ projectId, commit }) };
}
export async function readTimeline(
	link: NonNullable<ReturnType<typeof timelineLink>>,
	signal: AbortSignal
) {
	const response = await fetch(link.path, {
		credentials: 'same-origin',
		cache: 'no-store',
		redirect: 'error',
		signal
	});
	if (!response.ok) throw Error('Timeline unavailable');
	const result = z
		.object({
			kind: z.literal('temporal-design'),
			revision: timelineVersion,
			playerVersion: z.literal('1.0.0'),
			conversations: z.array(z.custom<TimelineScene>(validScene)).max(80)
		})
		.parse(await response.json());
	if (
		result.revision !== link.revision ||
		new Set(result.conversations.map((c) => c.id)).size !== result.conversations.length
	)
		throw Error('Timeline changed');
	return result.conversations;
}
function validScene(scene: unknown) {
	const candidate = z
		.object({
			id: z.string().min(1),
			title: z.string().min(1),
			segments: z.object({
				opening: z.object({
					choice: z.object({
						options: z
							.array(z.object({ id: z.string(), to: z.string() }))
							.min(2)
							.max(4)
					})
				})
			})
		})
		.safeParse(scene);
	return candidate.success && timelinePlayer.validate(scene as TimelineScene).length === 0;
}
