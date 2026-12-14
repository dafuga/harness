import type { TrackerSources } from '../project-overview/projectOverviewTracker.types';
import { boardCard, latestNotes } from './homeBoardCards';
import { boardWork, listItemWork } from './homeItemWork';
import { buildHomeOpenAsks } from './homeOpenAsks';
import { homeReadStamp } from './homeReadStamp';
import type { HomeTaskDetailRead, HomeReadResult } from './homeReads.types';

const noteLimit = 20;
const noteLength = 1000;

/** The task operation: one task with its card, its latest notes and its open question. */
export async function readTaskDetail(
	data: {
		sources: () => Promise<TrackerSources | null>;
		now: () => number;
	},
	itemId: string
): Promise<HomeReadResult<HomeTaskDetailRead>> {
	const sources = await data.sources();
	if (!sources) return { status: 'unavailable' };
	const now = data.now();
	const stamp = homeReadStamp(sources.items, now);
	const items = sources.items.filter((item) => item.id === itemId);
	const [work] = listItemWork({ ...sources, items }, now);
	if (!work) return { status: 'ready', ...stamp, task: null };
	const notes = latestNotes(work.item.notes_log ?? [], noteLimit, noteLength);
	const ask = buildHomeOpenAsks(items)[0] ?? null;
	return { status: 'ready', ...stamp, task: { card: boardCard(boardWork(work)), notes, ask } };
}
