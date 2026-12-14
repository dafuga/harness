import type { TrackerSources } from '../project-overview/projectOverviewTracker.types';
import { buildHomeBoard } from './homeBoardCards';
import { listBoardWork, listItemWork } from './homeItemWork';
import { homeReadStamp } from './homeReadStamp';
import type { HomeTasksBoardRead, HomeReadResult } from './homeReads.types';

/** The board operation: every task by column, with finished ones of the last seven days. */
export async function readTasksBoard(data: {
	sources: () => Promise<TrackerSources | null>;
	now: () => number;
}): Promise<HomeReadResult<HomeTasksBoardRead>> {
	const sources = await data.sources();
	if (!sources) return { status: 'unavailable' };
	const now = data.now();
	const { cards, counts } = buildHomeBoard(listBoardWork(listItemWork(sources, now)), now);
	const total = counts.reduce(
		(sum, { todo, progress, blocked, done }) => sum + todo + progress + blocked + done,
		0
	);
	return { status: 'ready', ...homeReadStamp(sources.items, now), cards, total };
}
