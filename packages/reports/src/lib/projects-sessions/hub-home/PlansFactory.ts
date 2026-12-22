import type { PrototypeImportSummary } from './prototypeReview.types';
import type { HomeLiveOverview, HomeWorkRow } from './homeLive.types';
import type { HomeAgent, HomePlan } from './hubHome.types';

import {
	buildMapSegments,
	isValidMapProgress,
	planOwner,
	planPictures,
	type MapSegmentState
} from './plansView';

export {
	buildMapSegments,
	formatMapReadAt,
	isValidMapProgress,
	planOwner,
	planPictures
} from './plansView';
export type { MapSegmentState, ValidMapProgress } from './plansView';

export function planProgress(plan: HomePlan, map?: MapSummary) {
	if (map) {
		const draft = plan.state === 'draft';
		if (!isValidMapProgress(map.progress)) {
			return {
				kind: 'map' as const,
				draft,
				done: null,
				total: null,
				segments: [] as MapSegmentState[],
				text: 'Ticket counts unavailable'
			};
		}
		const { done, total, working, blocked } = map.progress;
		const noun = total === 1 ? 'ticket' : 'tickets';
		return {
			kind: 'map' as const,
			draft,
			done,
			total,
			segments: draft
				? ([] as MapSegmentState[])
				: buildMapSegments({ total, done, working, blocked }),
			text: draft ? `Map with ${total} ${noun}, waiting for you` : `${done} of ${total} ${noun}`
		};
	}
	const noun = plan.total === 1 ? 'step' : 'steps';
	return {
		kind: 'steps' as const,
		draft: false,
		done: plan.done,
		total: plan.total,
		segments: [] as MapSegmentState[],
		text: `${plan.done} of ${plan.total} ${noun}`
	};
}

export function planCard(plan: HomePlan, agents: readonly HomeAgent[], map?: MapSummary) {
	const owner = planOwner(plan, agents);
	const waiting =
		plan.state === 'in-review' || (plan.state !== 'done' && owner?.state === 'needs-you');
	const status = waiting
		? 'needs you'
		: {
				draft: 'draft',
				approved: 'queued',
				'in-progress': 'running',
				done: 'done',
				'in-review': 'in review'
			}[plan.state];
	return {
		plan,
		map,
		progress: planProgress(plan, map),
		waiting,
		status,
		model: owner?.model,
		images: planPictures(plan).length,
		prototypeReady: Boolean(plan.prototypeReady),
		comments: typeof plan.commentCount === 'number' && plan.commentCount > 0 ? plan.commentCount : 0,
		toReview: typeof plan.toReview === 'number' && plan.toReview > 0 ? plan.toReview : 0
	};
}

export function planCards(
	plans: readonly HomePlan[],
	agents: readonly HomeAgent[],
	maps?: ReadonlyMap<string, MapSummary>
) {
	const cards = plans.map((plan) => planCard(plan, agents, maps?.get(plan.id)));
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

export function initialProjectPlans(imports: readonly PrototypeImportSummary[]) {
	const current = new Map(imports.map((item) => [item.project, item]));
	return Array.from(current.values(), (prototype) => ({
		id: 'initial:' + prototype.project,
		title: prototype.name + ' · Initial plan',
		prototype,
		sections: ['Prototype', 'Pages', 'Components', 'Factories'] as const
	}));
}
