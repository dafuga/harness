import { scopeTimeline } from './timelinesView';
import { readHub } from '@dafuga01/factory-runtime/modules/readHub';
import { z } from 'zod';
import { timelineVersion, timelinePlayer, type TimelineScene } from './TimelinesFactory';
import type { TrackerArtifact } from '../../../../../../src/utils/projects-sessions/trackerPlanning.types';
import type { HomePlan } from './hubHome.types';

function publishedUrl(address: string) {
	if (!URL.canParse(address)) return null;
	const url = new URL(address);
	if (url.protocol !== 'https:' || url.origin !== globalThis.location?.origin) return null;
	return address === url.origin + url.pathname + url.search ? url : null;
}

function attachmentLinks(artifact: TrackerArtifact) {
	return [
		...(artifact.links ?? []),
		...(artifact.pages ?? []).flatMap((page) => page.links ?? [])
	].filter((link) => link.kind !== 'image');
}

export function timelineLink(plan: HomePlan) {
	const artifacts = plan.planning?.artifacts;
	if (!artifacts) return null;
	for (const stage of ['build', 'design', 'detail', 'idea'] as const) {
		const artifact = artifacts[stage];
		if (!artifact) continue;
		let selected = null;
		for (const link of attachmentLinks(artifact)) {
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
	const url = publishedUrl(address);
	if (!url) return null;
	const revision = url.pathname.match(/^\/api\/timelines\/([a-f0-9]{64})$/)?.[1];
	const projectId = z.uuid().safeParse(url.searchParams.get('projectId')).data;
	const commit = url.searchParams.get('commit');
	if (
		!revision ||
		!projectId ||
		!commit ||
		!/^[a-f0-9]{40}$/.test(commit) ||
		url.searchParams.size !== 2
	)
		return null;
	return { revision, path: url.pathname + '?' + new URLSearchParams({ projectId, commit }) };
}
const read = readHub({ cache: 'no-store' });
export async function readTimeline(
	link: NonNullable<ReturnType<typeof timelineLink>>,
	signal: AbortSignal
) {
	const response = await read(link.path, { send: fetch, signal });
	if (!response.ok) throw Error('Timeline unavailable');
	const result = z
		.object({
			kind: z.literal('temporal-design'),
			revision: timelineVersion,
			playerVersion: z.literal('1.0.0'),
			conversations: z.array(z.custom<TimelineScene>(validScene)).max(80)
		})
		.parse(response.data);
	if (
		result.revision !== link.revision ||
		new Set(result.conversations.map((c) => c.id)).size !== result.conversations.length
	)
		throw Error('Timeline changed');
	const project = new URLSearchParams(link.path.split('?')[1]).get('projectId');
	if (project) scopeTimeline(result.conversations, project, result.revision);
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
