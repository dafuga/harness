import type { HomeLiveOverview, HomeWorkRow } from './homeLive.types';
import type { HomeAgent, HomePlan } from './hubHome.types';

function imageCount(plan: HomePlan) {
	const urls = new Set<string>();
	for (const artifact of Object.values(plan.planning?.artifacts ?? {})) {
		const links = [
			...(artifact.links ?? []),
			...(artifact.pages ?? []).flatMap((page) => page.links ?? [])
		];
		for (const link of links) if (link.kind === 'image') urls.add(link.url);
	}
	return urls.size;
}

export function planCard(plan: HomePlan, agents: readonly HomeAgent[]) {
	const ids = new Set([plan.id, ...plan.steps.filter((step) => !step.done).map((step) => step.id)]);
	const owner = agents.find((agent) => agent.itemId && ids.has(agent.itemId));
	const waiting =
		plan.state === 'in-review' || (plan.state !== 'done' && owner?.state === 'needs-you');
	const status = waiting
		? 'needs you'
		: {
				draft: 'draft',
				approved: 'approved',
				'in-progress': 'running',
				done: 'done',
				'in-review': 'in review'
			}[plan.state];
	return { plan, waiting, status, model: owner?.model, images: imageCount(plan) };
}

export function planCards(plans: readonly HomePlan[], agents: readonly HomeAgent[]) {
	const cards = plans.map((plan) => planCard(plan, agents));
	return { cards, waiting: cards.filter((card) => card.waiting).length };
}

export type MapSummary = {
	itemId: string;
	title: string;
	url: string;
	progress?: HomeWorkRow['mapProgress'];
};
type MapRow = Pick<HomeWorkRow, 'map' | 'mapProgress' | 'title' | 'itemId'>;
export function collectMaps(rows: readonly MapRow[]) {
	const maps = new Map<string, MapSummary>();
	for (const { map, itemId, title, mapProgress } of rows) {
		if (!map || !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/[1-9]\d*$/.test(map)) continue;
		const previous = maps.get(itemId);
		if (previous && (previous.progress?.checkedAt ?? '') >= (mapProgress?.checkedAt ?? ''))
			continue;
		maps.set(itemId, { itemId, title, url: map, progress: mapProgress });
	}
	return maps;
}
export function linkedMaps(overview?: HomeLiveOverview) {
	const work = overview?.projects.flatMap((p) => p.rows) ?? [];
	const board =
		overview?.board?.cards.map(({ row, map, mapProgress }) => ({
			itemId: row.itemId,
			title: row.title,
			map: map ?? row.map,
			mapProgress: mapProgress ?? row.mapProgress
		})) ?? [];
	return collectMaps([...board, ...work]);
}
