// @harness-uid u_5kww6pcdri
import type { TrackerSources } from '../project-overview/projectOverviewTracker.types';
import { latestNotes } from './homeBoardCards';
import { listItemWork } from './homeItemWork';
import { buildHomeOpenAsks } from './homeOpenAsks';
import { homeReadStamp } from './homeReadStamp';
import { homeTaskCard } from './homeTaskCards';
import type { HomeTaskDetailRead, HomeReadResult } from './homeReads.types';

const noteLimit = 20;
const noteLength = 1000;

/** The task operation: the one task read, with its card, its latest notes and its open question. */
export async function readTaskDetail(data: {
	sources: () => Promise<TrackerSources | null>;
	now: () => number;
}): Promise<HomeReadResult<HomeTaskDetailRead>> {
	const sources = await data.sources();
	if (!sources) return { status: 'unavailable' };
	const now = data.now();
	const stamp = homeReadStamp(sources.items, now);
	const [work] = listItemWork(sources, now);
	if (!work) return { status: 'ready', ...stamp, task: null };
	const notes = latestNotes(work.item.notes_log ?? [], noteLimit, noteLength);
	const ask = buildHomeOpenAsks(sources.items)[0] ?? null;
	return { status: 'ready', ...stamp, task: { card: homeTaskCard(work), notes, ask } };
}
