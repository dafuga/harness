import type { TrackerSources } from '../project-overview/projectOverviewTracker.types';
import type { HomeBoardCard, HomeBoardColumn } from './homeBoard.types';
import { buildHomeBoard } from './homeBoardCards';
import { listBoardWork, listItemWork } from './homeItemWork';
import { homeReadStamp } from './homeReadStamp';
import type { HomeReadResult, HomeTasksBoardRead, HomeTasksPage } from './homeReads.types';

const shown: HomeBoardColumn[] = ['progress', 'blocked', 'done'];
const firstCards = 20;

function newestFirst(a: HomeBoardCard, b: HomeBoardCard) {
	return b.row.updatedAt.localeCompare(a.row.updatedAt) || a.row.key.localeCompare(b.row.key);
}

/** The board operation: the start of each column with its true total, or more of one column. */
export async function readTasksBoard(
	data: { sources: () => Promise<TrackerSources | null>; now: () => number },
	page?: HomeTasksPage
): Promise<HomeReadResult<HomeTasksBoardRead>> {
	const sources = await data.sources();
	if (!sources) return { status: 'unavailable' };
	const now = data.now();
	const { cards } = buildHomeBoard(listBoardWork(listItemWork(sources, now)), now);
	const byColumn = Map.groupBy(cards.sort(newestFirst), (card) => card.column);
	const pages = page ? [page] : shown.map((column) => ({ column, offset: 0, limit: firstCards }));
	const columns = pages.map(({ column, offset, limit }) => {
		const all = byColumn.get(column) ?? [];
		return { column, cards: all.slice(offset, offset + limit), offset, total: all.length };
	});
	const notStarted = byColumn.get('todo')?.length ?? 0;
	return { status: 'ready', ...homeReadStamp(sources.items, now), columns, notStarted };
}
