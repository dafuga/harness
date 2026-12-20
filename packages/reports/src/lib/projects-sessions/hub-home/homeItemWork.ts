// @harness-uid u_kkw3q7cqwz
import { DAY_MS } from '../project-overview/projectOverviewItems';
import {
	trackerNonWorkAgent,
	trackerReminderTitle
} from '../../../../../../src/utils/projects-sessions/trackerUnattendedHold';
import { trackerReminderGroup } from '../../../../../../src/utils/projects-sessions/trackerUpcomingReminder';
import { isIncludedItem } from '../project-overview/projectOverviewPrivacy';
import type {
	IncludedTrackerItem,
	TrackerItemRecord,
	TrackerRunRecord,
	TrackerSources
} from '../project-overview/projectOverviewTracker.types';
import { isActiveHomeRun } from './buildHomeMachines';
import { homeBoardColumn, type HomeBoardWork } from './homeBoardCards';
import type { HomeWorkRow, HomeWorkState, ItemWork } from './homeLive.types';
import { homeLaunchPause } from './homeSchedule';
import { homeText } from './homeTrackerText';
import { workRow } from './homeWorkRows';

const stateOrder: HomeWorkState[] = ['running', 'offline', 'queued', 'blocked', 'finished'];

export function liveState(run: TrackerRunRecord, offline: ReadonlySet<string>): HomeWorkState {
	if (!isActiveHomeRun(run)) return 'queued';
	return run.node && offline.has(run.node) ? 'offline' : 'running';
}

function endedToday(work: ItemWork) {
	return work.runs
		.filter((run) => run.ended_at !== null && work.now - run.ended_at <= DAY_MS)
		.sort((a, b) => (b.ended_at ?? 0) - (a.ended_at ?? 0))[0];
}

/** The current request can be pending before Tracker creates a run. */
function restingRow(work: ItemWork): HomeWorkRow[] {
	const { item, runs } = work;
	if (item.status === 'blocked') return [workRow(work, 'blocked')];
	const pending =
		item.launchRequested &&
		!runs.some((run) => run.auto_token && run.auto_token === item.launchToken);
	if (pending && ['open', 'in_progress'].includes(item.status)) return [workRow(work, 'queued')];
	if (item.status === 'in_progress') return [unreconciledRow(work)];
	const hold = homeLaunchPause(item, work.now);
	if (hold)
		return [
			{
				...workRow(work, 'blocked'),
				now: homeText(hold.reason, 200),
				launchHold: { until: hold.until }
			}
		];
	const last = endedToday(work);
	return last ? [workRow(work, 'finished', last)] : [];
}

function unreconciledRow(work: ItemWork): HomeWorkRow {
	const last = endedToday(work);
	const reason = homeText(work.item.blocked_reason ?? last?.failure_reason, 240);
	return {
		...workRow(work, 'blocked'),
		status: 'blocked',
		now: reason ?? 'Waiting for Tracker to reconcile this item'
	};
}

export function itemRows(work: ItemWork): HomeWorkRow[] {
	const live = work.runs.filter((run) => run.ended_at === null && run.state !== 'finished');
	if (!live.length) return restingRow(work);
	return live.map((run) => workRow(work, liveState(run, work.offline), run));
}

export function byAttention(a: HomeWorkRow, b: HomeWorkRow) {
	return (
		stateOrder.indexOf(a.state) - stateOrder.indexOf(b.state) ||
		b.updatedAt.localeCompare(a.updatedAt) ||
		a.key.localeCompare(b.key)
	);
}

/** @pure Each run once, however many times the synced list repeats it. */
export function runsByItem(runs: TrackerRunRecord[]) {
	const unique = new Map(runs.map((run) => [`${run.node ?? ''}:${run.id}`, run]));
	return Map.groupBy(unique.values(), (run) => run.item_id);
}

/** An item that may be described. One without a project is still work, so it is kept. */
export function listedItem(item: TrackerItemRecord): IncludedTrackerItem | null {
	const named = { ...item, agent: item.agent || 'No project' };
	return isIncludedItem(named) ? named : null;
}

/** The row an item's card shows: its most pressing one, or its state at rest. */
export function boardWork(work: ItemWork) {
	const { item } = work;
	if (item.status === 'done') return { item, row: workRow(work, 'finished') };
	const live = itemRows(work).sort(byAttention)[0];
	const row = live && live.state !== 'finished' ? live : { ...workRow(work, 'queued'), now: null };
	return { item, row: item.status === 'blocked' ? workRow(work, 'blocked') : row };
}

function belongsInWorkList(item: TrackerItemRecord): boolean {
	// The Work composer assigns Daniel as owner. Without a due date or alarm,
	// that project task has no entry in Reminders and belongs on the board.
	const group = trackerReminderGroup(item);
	if (!group) return true;
	return (
		group === 'work' &&
		item.kind === 'task' &&
		item.project === item.agent &&
		!item.due &&
		!item.remindAt
	);
}

function belongsOnBoard({ item, row }: HomeBoardWork): boolean {
	if (homeBoardColumn(row) !== 'todo') return true;
	return (
		(!item.kind || item.kind === 'task') &&
		!item.recurring &&
		!item.every &&
		!trackerReminderTitle(item.title) &&
		belongsInWorkList(item) &&
		!trackerNonWorkAgent(item.agent)
	);
}

/** @pure Every listed item with its own runs and the computers the Tracker reports offline. */
export function listItemWork(sources: TrackerSources, now: number): ItemWork[] {
	const offline = new Set(
		sources.machines.filter((entry) => entry.status === 'offline').map((entry) => entry.node)
	);
	const runs = runsByItem(sources.runs);
	return sources.items.flatMap((entry) => {
		const item = listedItem(entry);
		return item ? [{ item, runs: runs.get(item.id) ?? [], offline, now }] : [];
	});
}

/** @pure The rows the board shows: one for each item that is work, not a reminder or a plan. */
export function listBoardWork(works: ItemWork[]): HomeBoardWork[] {
	return works.map(boardWork).filter(belongsOnBoard);
}
