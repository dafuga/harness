import type { HomeWorkRow } from './homeLive.types';
import type { HomeAgent, HomePlan } from './hubHome.types';

import { trackerArtifactUrlSchema } from '../../../../../../src/utils/projects-sessions/trackerPlanning';

function isPicture(kind: string | undefined, url: string) {
	return kind ? kind === 'image' : /[.](png|webp|jpe?g|avif|gif)$/i.test(new URL(url).pathname);
}

export function planPictures(plan: HomePlan) {
	const pictures: { url: string; label: string }[] = [];
	const urls = new Set<string>();
	for (const artifact of Object.values(plan.planning?.artifacts ?? {})) {
		const links = [
			...(artifact.links ?? []),
			...(artifact.pages ?? []).flatMap((page) => page.links ?? [])
		];
		for (const link of links) {
			const safe = trackerArtifactUrlSchema.safeParse(link.url);
			if (!safe.success || urls.has(safe.data)) continue;
			if (!isPicture(link.kind, safe.data)) continue;
			urls.add(safe.data);
			pictures.push({ label: link.label, url: safe.data });
		}
	}
	return pictures;
}

// A project can have several agents. Only an item assignment identifies the relevant chat.
export function planOwner(plan: HomePlan, agents: readonly HomeAgent[]) {
	const ids = new Set(plan.steps.filter((step) => !step.done).map((step) => step.id));
	const online = agents.filter((agent) => agent.state !== 'offline' && agent.itemId);
	return (
		online.find((agent) => agent.itemId === plan.id) ??
		online.find((agent) => agent.itemId && ids.has(agent.itemId))
	);
}

export type MapSegmentState = 'done' | 'working' | 'you' | 'blocked' | 'open';
export type ValidMapProgress = NonNullable<HomeWorkRow['mapProgress']> & {
	done: number;
	total: number;
};
const MAX_MAP_SEGMENTS = 32;

function allocateSlots(room: number, count: number, size: number, total: number) {
	return room > 0 && count > 0
		? Math.min(room, Math.max(1, Math.floor((count * size) / total)))
		: 0;
}

export function isValidMapProgress(
	progress: HomeWorkRow['mapProgress']
): progress is ValidMapProgress {
	return (
		progress != null &&
		progress.done != null &&
		progress.total != null &&
		progress.done >= 0 &&
		progress.total >= progress.done
	);
}

export function buildMapSegments(counts: {
	total: number;
	done: number;
	working?: number | null;
	you?: number | null;
	blocked?: number | null;
}): MapSegmentState[] {
	const { total, done } = counts;
	if (total <= 0) return [];
	const size = Math.min(total, MAX_MAP_SEGMENTS);
	const doneSlots = done >= total ? size : Math.min(size - 1, Math.floor((done * size) / total));
	const openTotal = total - done;
	const openSlots = size - doneSlots;
	const blockedCount = Math.min(openTotal, Math.max(0, counts.blocked ?? 0));
	const youCount = Math.min(openTotal - blockedCount, Math.max(0, counts.you ?? 0));
	const workingCount = Math.min(
		openTotal - blockedCount - youCount,
		Math.max(0, counts.working ?? 0)
	);
	const blockedSlots = allocateSlots(openSlots, blockedCount, size, total);
	const youSlots = allocateSlots(openSlots - blockedSlots, youCount, size, total);
	const workingSlots = allocateSlots(
		openSlots - blockedSlots - youSlots,
		workingCount,
		size,
		total
	);
	const openSlotsLeft = size - doneSlots - blockedSlots - youSlots - workingSlots;
	return [
		...Array<MapSegmentState>(doneSlots).fill('done'),
		...Array<MapSegmentState>(workingSlots).fill('working'),
		...Array<MapSegmentState>(youSlots).fill('you'),
		...Array<MapSegmentState>(blockedSlots).fill('blocked'),
		...Array<MapSegmentState>(openSlotsLeft).fill('open')
	];
}

export function formatMapReadAt(value: string | null | undefined): string | null {
	const trimmed = value?.trim();
	if (!trimmed) return null;
	const utc = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?Z$/i.exec(trimmed);
	return utc ? `${utc[1]} ${utc[2]} UTC` : trimmed;
}
