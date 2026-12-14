import type { TrackerSources } from '../project-overview/projectOverviewTracker.types';
import { listItemWork } from './homeItemWork';
import { homeReadStamp } from './homeReadStamp';
import type { HomeReadResult, HomeTasksBoardRead, HomeTasksPage } from './homeReads.types';
import { homeTaskCard, onHomeTaskBoard } from './homeTaskCards';
import type { HomeTaskCard, HomeTaskColumn } from './homeTaskCards.types';
import { shownItems } from './shownItems';

const order: HomeTaskColumn[] = ['needs-you', 'blocked', 'progress', 'todo', 'done'];
const firstCards = 20;

/** Questions oldest first, as in the Needs you list; everything else newest change first. */
function compare(a: HomeTaskCard, b: HomeTaskCard) {
	const time =
		a.ask && b.ask
			? a.ask.since.localeCompare(b.ask.since)
			: b.row.updatedAt.localeCompare(a.row.updatedAt);
	return time || a.row.itemId.localeCompare(b.row.itemId);
}

/**
 * The board operation: the start of each column with its true total, or more of one column. Takes
 * every item there is, so what is left out can be counted: ignored ones, and private ones.
 */
export async function readTasksBoard(
	data: { sources: () => Promise<TrackerSources | null>; now: () => number },
	page?: HomeTasksPage
): Promise<HomeReadResult<HomeTasksBoardRead>> {
	const sources = await data.sources();
	if (!sources) return { status: 'unavailable' };
	const now = data.now();
	const kept = sources.items.filter((item) => !item.deleted);
	const items = shownItems(kept);
	const ignored = kept.filter((item) => item.status === 'ignored').length;
	const cards = listItemWork({ ...sources, items }, now)
		.filter(onHomeTaskBoard)
		.map(homeTaskCard);
	const byColumn = Map.groupBy(cards.sort(compare), (card) => card.column);
	const pages = page ? [page] : order.map((column) => ({ column, offset: 0, limit: firstCards }));
	const columns = pages.map(({ column, offset, limit }) => {
		const all = byColumn.get(column) ?? [];
		return { column, cards: all.slice(offset, offset + limit), offset, total: all.length };
	});
	const leftOut = { ignored, private: kept.length - ignored - items.length };
	return { status: 'ready', ...homeReadStamp(items, now), columns, leftOut };
}
