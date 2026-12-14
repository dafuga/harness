// @harness-uid u_rtoimcxz7r
import { trackerStructuredAsk } from '../../../../../../src/utils/projects-sessions/trackerStructuredAsk';
import { isWithin, WEEK_MS } from '../project-overview/projectOverviewItems';
import { isActiveHomeRun } from './buildHomeMachines';
import { boardCard } from './homeBoardCards';
import { byAttention, liveState } from './homeItemWork';
import type { HomeWorkRow, ItemWork } from './homeLive.types';
import { buildHomeOpenAsks } from './homeOpenAsks';
import { homeLaunchPause } from './homeSchedule';
import type { HomeTaskCard, HomeTaskColumn, HomeTaskRest } from './homeTaskCards.types';
import { homeText } from './homeTrackerText';
import { homeWorkNow } from './homeWorkNow';
import { workRow } from './homeWorkRows';

const heldText = 'Chief of Staff is checking a question';

/**
 * @pure The one column of an item, in Daniel's order. Only the Tracker's own status makes it done:
 * never a note, a finished run or an answer. Whatever nothing else claims is still to do.
 */
export function homeTaskColumn(work: ItemWork): HomeTaskColumn {
	const { item, runs } = work;
	if (item.status === 'done') return 'done';
	if (trackerStructuredAsk(item)) return 'needs-you';
	if (item.status === 'blocked' || item.heldForReview) return 'blocked';
	return item.status === 'in_progress' || runs.some(isActiveHomeRun) ? 'progress' : 'todo';
}

function liveRow(work: ItemWork): HomeWorkRow | undefined {
	return work.runs
		.filter((run) => run.ended_at === null && run.state !== 'finished')
		.map((run) => workRow(work, liveState(run, work.offline), run))
		.sort(byAttention)[0];
}

/** Why it waits or what was last noted; the row of its session when it has one. */
function cardRow(work: ItemWork, column: HomeTaskColumn): HomeWorkRow {
	const { item, now } = work;
	if (column === 'done') return workRow(work, 'finished');
	const row = liveRow(work) ?? workRow(work, column === 'blocked' ? 'blocked' : 'queued');
	if (column === 'blocked')
		return { ...row, now: item.heldForReview ? heldText : homeWorkNow(item) };
	const pause = column === 'todo' && homeLaunchPause(item, now);
	return { ...row, now: pause ? homeText(pause.reason, 200) : homeWorkNow(item) };
}

function restOf({ item, runs, now }: ItemWork): HomeTaskRest | undefined {
	const later = (time?: string | null) => Boolean(time) && Date.parse(time ?? '') > now;
	if (later(item.parkedUntil)) return 'parked';
	if (item.kind !== 'reminder' && later(item.remindAt)) return 'snoozed';
	const waiting = runs.some((run) => run.ended_at === null && !isActiveHomeRun(run));
	return item.launchRequested || waiting ? 'queued' : undefined;
}

/** @pure One item as its card, in its one column. */
export function homeTaskCard(work: ItemWork): HomeTaskCard {
	const { item } = work;
	const column = homeTaskColumn(work);
	const resting = column === 'done' || column === 'progress' ? undefined : restOf(work);
	const ask = column === 'needs-you' ? buildHomeOpenAsks([item])[0] : undefined;
	return {
		...boardCard({ item, row: cardRow(work, column) }),
		column,
		kind: homeText(item.kind, 40) ?? 'task',
		...(resting && { rest: resting }),
		...(ask && { ask }),
		...(column === 'blocked' && item.heldForReview && { held: true as const }),
		...(item.unknownStatus && { unknownStatus: true as const })
	};
}

/** @pure Open items all stay; done ones stay for seven days after their last change. */
export function onHomeTaskBoard(work: ItemWork): boolean {
	const { item, now } = work;
	return item.status !== 'done' || isWithin(item.updated_at, WEEK_MS, now);
}
