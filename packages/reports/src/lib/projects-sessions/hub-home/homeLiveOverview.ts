// @harness-uid u_dpe5j4r3is
import { DAY_MS, isoTime } from '../project-overview/projectOverviewItems';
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
import type {
	HomeLiveOverview,
	HomeWorkProject,
	HomeWorkRow,
	HomeWorkState,
	ItemWork
} from './homeLive.types';
import { homeText } from './homeTrackerText';
import { buildHomeMachines, isActiveHomeRun } from './buildHomeMachines';
import { homeLaunchPause } from './homeSchedule';
import { workRow } from './homeWorkRows';
import { buildHomeBoard, homeBoardColumn, type HomeBoardWork } from './homeBoardCards';

export const homeLiveLimits = { projects: 200, rows: 100 } as const;
const stateOrder: HomeWorkState[] = ['running', 'offline', 'queued', 'blocked', 'finished'];

function liveState(run: TrackerRunRecord, offline: ReadonlySet<string>): HomeWorkState {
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

function itemRows(work: ItemWork): HomeWorkRow[] {
	const live = work.runs.filter((run) => run.ended_at === null && run.state !== 'finished');
	if (!live.length) return restingRow(work);
	return live.map((run) => workRow(work, liveState(run, work.offline), run));
}

function byAttention(a: HomeWorkRow, b: HomeWorkRow) {
	return (
		stateOrder.indexOf(a.state) - stateOrder.indexOf(b.state) ||
		b.updatedAt.localeCompare(a.updatedAt) ||
		a.key.localeCompare(b.key)
	);
}

function workProject(agent: string, works: ItemWork[]) {
	const counts = { open: 0, in_progress: 0, blocked: 0, done: 0 };
	for (const { item } of works) counts[item.status] += 1;
	const rows = works.flatMap(itemRows).sort(byAttention);
	const project: HomeWorkProject = {
		agent: homeText(agent, 200) ?? 'No project',
		running: rows.filter((row) => row.state === 'running').length,
		blockedRows: rows.filter((row) => row.state === 'blocked').length,
		waitingRows: rows.filter((row) => row.state === 'queued' || row.state === 'offline').length,
		totalRows: rows.length,
		counts,
		rows: rows.slice(0, homeLiveLimits.rows),
		updatedAt: works
			.map(({ item }) => isoTime(item.updated_at))
			.sort()
			.at(-1)!
	};
	return { project, omitted: rows.length - project.rows.length };
}

function byActivity(a: HomeWorkProject, b: HomeWorkProject) {
	return (
		b.running - a.running ||
		Number(b.rows.length > 0) - Number(a.rows.length > 0) ||
		b.updatedAt.localeCompare(a.updatedAt) ||
		a.agent.localeCompare(b.agent)
	);
}

/** Each run once, however many times the synced list repeats it. */
function runsByItem(runs: TrackerRunRecord[]) {
	const unique = new Map(runs.map((run) => [`${run.node ?? ''}:${run.id}`, run]));
	return Map.groupBy(unique.values(), (run) => run.item_id);
}

/** An item that may be described. One without a project is still work, so it is kept. */
function listed(item: TrackerItemRecord): IncludedTrackerItem | null {
	const named = { ...item, agent: item.agent || 'No project' };
	return isIncludedItem(named) ? named : null;
}

function activeAgentCount(
	items: IncludedTrackerItem[],
	runs: ReadonlyMap<string, TrackerRunRecord[]>,
	offline: ReadonlySet<string>
) {
	const identities = new Set<string>();
	for (const item of items) {
		if (
			!runs
				.get(item.id)
				?.some((run) => run.ended_at === null && liveState(run, offline) === 'running')
		)
			continue;
		const project = (item.project?.trim() || item.agent).toLowerCase();
		const owner = item.owner?.trim().toLowerCase() || null;
		identities.add(JSON.stringify([project, owner]));
	}
	return identities.size;
}

/** The row an item's card shows: its most pressing one, or its state at rest. */
function boardWork(work: ItemWork) {
	const { item } = work;
	if (item.status === 'done') return { item, row: workRow(work, 'finished') };
	const live = itemRows(work).sort(byAttention)[0];
	const row = live && live.state !== 'finished' ? live : { ...workRow(work, 'queued'), now: null };
	return { item, row: item.status === 'blocked' ? workRow(work, 'blocked') : row };
}

function belongsOnBoard({ item, row }: HomeBoardWork): boolean {
	if (homeBoardColumn(row) !== 'todo') return true;
	return (
		(!item.kind || item.kind === 'task') &&
		!item.recurring &&
		!item.every &&
		!trackerReminderTitle(item.title) &&
		!trackerReminderGroup(item) &&
		!trackerNonWorkAgent(item.agent)
	);
}

/**
 * @pure Every project, session and run these Tracker records hold. Private and ignored items are
 * never described; their live runs are only counted, so the totals stay honest.
 */
export function buildHomeLiveOverview(sources: TrackerSources, now: number): HomeLiveOverview {
	const offline = new Set(
		sources.machines.filter((entry) => entry.status === 'offline').map((entry) => entry.node)
	);
	const items = sources.items.flatMap((item) => listed(item) ?? []);
	const runs = runsByItem(sources.runs);
	const shown = new Set(items.map((item) => item.id));
	const hiddenRuns = [...runs]
		.filter(([id]) => !shown.has(id))
		.flatMap(([, own]) => own)
		.filter((run) => run.state === 'running' && run.ended_at === null).length;
	const built = [...Map.groupBy(items, (item) => item.agent)].map(([agent, own]) =>
		workProject(
			agent,
			own.map((item) => ({ item, runs: runs.get(item.id) ?? [], offline, now }))
		)
	);
	const projects = built.map((entry) => entry.project).sort(byActivity);
	const board = buildHomeBoard(
		items
			.map((item) => boardWork({ item, runs: runs.get(item.id) ?? [], offline, now }))
			.filter(belongsOnBoard),
		now
	);
	return {
		readAt: new Date(now).toISOString(),
		projects: projects.slice(0, homeLiveLimits.projects),
		machines: buildHomeMachines(sources, runs, shown),
		hiddenRuns,
		runningAgentCount: activeAgentCount(items, runs, offline),
		board,
		omittedRows:
			built.reduce((sum, entry) => sum + entry.omitted, 0) +
			projects.slice(homeLiveLimits.projects).reduce((sum, entry) => sum + entry.rows.length, 0)
	};
}
