import type { HomeView } from '../../../components/projects-sessions/hub-home/hubHomeView.types';
import type { HomePlan } from './hubHome.types';
import type { PlanBeingBuilt } from './projectOverviewData.types';
export type { PlanBeingBuilt } from './projectOverviewData.types';
import type { HomeWorkProject } from './homeLive.types';
import type { OverviewCard } from '../project-overview/projectOverview.types';
import { stateLabel } from '../../../components/projects-sessions/project-overview/projectOverviewPresentation';
import {
	partCounts,
	type ProjectOverviewData,
	type ProjectOverviewTask,
	type ProjectPart,
	type ProjectTab
} from './ProjectsFactory';
import { agentOverviewRows } from './AgentsFactory.overview';
import { matchesProject } from './ProjectsFactory.nameMatch';
import { jobOverviewRows } from '../../../../../hub/src/lib/factories/SchedulesFactory.overview';
import { taskOverviewRows } from '../../../../../hub/src/lib/factories/TasksFactory.overview';

const PLAN_DOT: Partial<Record<HomePlan['state'], ProjectOverviewTask['dotColor']>> = {
	done: 'ok',
	'in-progress': 'info',
	'in-review': 'warn'
};
export function projectSummaryText(input: {
	projectName: string;
	tab: ProjectTab;
	platformCount?: number;
	parts: ProjectPart[] | null;
	tracker?: { state: OverviewCard['state']; needsYou?: number };
}): string {
	const { projectName, tab, parts, tracker } = input;
	if (tab === 'Platforms' && input.platformCount !== undefined) {
		const n = input.platformCount;
		return `${projectName} runs on ${n} ${n === 1 ? 'platform' : 'platforms'}`;
	}
	if (tab === 'Overview') {
		if (!tracker) return projectName;
		const word = tracker.needsYou === 1 ? 'needs' : 'need';
		const needs = tracker.needsYou !== undefined ? ` · ${tracker.needsYou} ${word} you` : '';
		return `${projectName}: ${stateLabel(tracker.state)}${needs}`;
	}
	return parts ? `${projectName}: ${partCounts(parts)}` : projectName;
}

export function partsEmptyMessage(category: string, query: string, onlyWork: boolean): string {
	if (onlyWork) return 'No queued work here.';
	if (query.trim()) return 'No matching parts.';
	return 'No ' + category.toLowerCase() + ' published.';
}

export function partsPlaceholder(input: {
	view: HomeView;
	selected?: { id: string };
	readExplorer: boolean;
}): { kind: 'empty' | 'loading'; text: string } {
	if (input.view.native && input.selected)
		return { kind: 'empty', text: 'Open the project to load its parts.' };
	const list = input.view.native ? input.view.native.projects : input.view.projects;
	if (!input.selected && !input.readExplorer && list !== null)
		return { kind: 'empty', text: 'No projects available.' };
	return { kind: 'loading', text: 'Loading parts…' };
}

function findLiveProject(view: HomeView, name: string): HomeWorkProject | undefined {
	if (!view.trackerConnected) return undefined;
	return view.computers?.snapshot?.liveOverview?.projects.find((p) =>
		matchesProject(p.agent, name)
	);
}

function findOverviewCard(view: HomeView, name: string): OverviewCard | undefined {
	const overview = view.overview?.status === 'ready' ? view.overview : view.trackerProjects;
	return overview?.projects.find((p) => matchesProject(p.agent, name));
}

function planRows(plans: HomePlan[] | null, projectName: string): ProjectOverviewTask[] {
	return (plans ?? [])
		.filter((plan) => matchesProject(plan.project, projectName))
		.map((plan) => ({
			id: 'plan:' + plan.id,
			title: plan.title,
			quietLine: `${plan.done} of ${plan.total} steps · ${plan.state}`,
			dotColor: PLAN_DOT[plan.state]
		}));
}

/** @pure The project's plans in progress, with the share of their steps that is done. */
export function plansBeingBuilt(plans: HomePlan[] | null, projectName: string): PlanBeingBuilt[] {
	return (plans ?? [])
		.filter((plan) => plan.state === 'in-progress' && matchesProject(plan.project, projectName))
		.map(({ id, title, done, total }) => ({
			id,
			title,
			quietLine:
				total > 0 ? `${Math.round((done / total) * 100)}% of the work done` : 'No steps listed yet'
		}));
}

function resolveNeedsYou(
	view: HomeView,
	projectName: string,
	hasProjectData: boolean,
	directoryNeedsYou?: number
): number | null {
	if (directoryNeedsYou !== undefined) return directoryNeedsYou;
	if (!view.openAsks.length && !hasProjectData) return null;
	return view.openAsks.filter(
		(ask) => matchesProject(ask.agentName, projectName) || matchesProject(ask.agentId, projectName)
	).length;
}

function resolveCounts(
	counts: OverviewCard['counts'] | undefined,
	needsYou: number | null
): ProjectOverviewData['counts'] {
	return {
		needsYou,
		inProgress: counts ? counts.in_progress : null,
		todo: counts ? counts.open : null,
		blocked: counts ? counts.blocked : null,
		done: counts ? counts.done : null
	};
}

export function buildProjectOverview(
	view: HomeView,
	projectName: string,
	directoryNeedsYou?: number
): ProjectOverviewData {
	const live = findLiveProject(view, projectName);
	const card = findOverviewCard(view, projectName);
	const needsYou = resolveNeedsYou(view, projectName, Boolean(live || card), directoryNeedsYou);
	const runs = [...(view.schedule ?? []), ...(view.pastDue ?? [])];
	return {
		counts: resolveCounts(live?.counts ?? card?.counts, needsYou),
		tasks: taskOverviewRows(live, card, projectName),
		plansAndJobs: [...planRows(view.plans, projectName), ...jobOverviewRows(runs, projectName)],
		agents: agentOverviewRows(view.agents, projectName)
	};
}
