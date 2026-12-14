import type { TrackerSources } from '../project-overview/projectOverviewTracker.types';
import { homeReadStamp } from './homeReadStamp';
import { datedRuns } from './homeSchedule';
import type { HomeReadResult, HomeScheduleRange, HomeScheduleRead } from './homeReads.types';

/** The schedule operation: the Tracker's dated work in one range, without reminders. */
export async function readSchedule(
	data: {
		sources: () => Promise<Pick<TrackerSources, 'items' | 'runs'> | null>;
		now: () => number;
	},
	{ from = 0, to = Infinity, offset, limit }: HomeScheduleRange
): Promise<HomeReadResult<HomeScheduleRead>> {
	const sources = await data.sources();
	if (!sources) return { status: 'unavailable' };
	const now = data.now();
	const items = sources.items.filter((item) => item.kind !== 'reminder');
	const { upcoming, passed } = datedRuns({ items, runs: sources.runs }, now);
	const dated = [...passed, ...upcoming]
		.filter(({ at }) => Date.parse(at) >= from && Date.parse(at) < to)
		.sort((left, right) => left.at.localeCompare(right.at) || left.id.localeCompare(right.id));
	return {
		status: 'ready',
		...homeReadStamp(items, now),
		runs: dated.slice(offset, offset + limit),
		offset,
		total: dated.length,
		claudeConnected: false
	};
}
