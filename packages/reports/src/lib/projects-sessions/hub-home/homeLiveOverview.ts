// @harness-uid u_dpe5j4r3is
import { isoTime } from '../project-overview/projectOverviewItems';
import type {
	IncludedTrackerItem,
	TrackerRunRecord,
	TrackerSources
} from '../project-overview/projectOverviewTracker.types';
import type { HomeLiveOverview, HomeWorkProject, ItemWork } from './homeLive.types';
import { homeText } from './homeTrackerText';
import { buildHomeMachines } from './buildHomeMachines';
import {
	byAttention,
	itemRows,
	listBoardWork,
	listItemWork,
	liveState,
	runsByItem
} from './homeItemWork';
import { buildHomeBoard } from './homeBoardCards';

export const homeLiveLimits = { projects: 200, rows: 100 } as const;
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

/**
 * @pure Every project, session and run these Tracker records hold. Private and ignored items are
 * never described; their live runs are only counted, so the totals stay honest.
 */
export function buildHomeLiveOverview(sources: TrackerSources, now: number): HomeLiveOverview {
	const offline = new Set(
		sources.machines.filter((entry) => entry.status === 'offline').map((entry) => entry.node)
	);
	const works = listItemWork(sources, now);
	const items = works.map((work) => work.item);
	const runs = runsByItem(sources.runs);
	const shown = new Set(items.map((item) => item.id));
	const hiddenRuns = [...runs]
		.filter(([id]) => !shown.has(id))
		.flatMap(([, own]) => own)
		.filter((run) => run.state === 'running' && run.ended_at === null).length;
	const built = [...Map.groupBy(works, ({ item }) => item.agent)].map(([agent, own]) =>
		workProject(agent, own)
	);
	const projects = built.map((entry) => entry.project).sort(byActivity);
	const board = buildHomeBoard(listBoardWork(works), now);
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
