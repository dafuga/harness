import type { HomeView } from '../../../components/projects-sessions/hub-home/hubHomeView.types';
import type { HomeAgent, HomePlan, HomeRun } from './hubHome.types';
import type { HomeWorkProject, HomeWorkState } from './homeLive.types';
import type { OverviewCard } from '../project-overview/projectOverview.types';
import { stateLabel } from '../../../components/projects-sessions/project-overview/projectOverviewPresentation';
import {
	partCounts,
	type ProjectOverviewData,
	type ProjectOverviewTask,
	type ProjectPart,
	type ProjectTab
} from './ProjectsFactory';

const WORK_DOT: Partial<Record<HomeWorkState, ProjectOverviewTask['dotColor']>> = {
	running: 'info',
	queued: 'warn',
	blocked: 'warn'
};
const ITEM_DOT: Partial<
	Record<OverviewCard['items'][number]['status'], ProjectOverviewTask['dotColor']>
> = {
	in_progress: 'info',
	blocked: 'warn'
};
const PLAN_DOT: Partial<Record<HomePlan['state'], ProjectOverviewTask['dotColor']>> = {
	done: 'ok',
	'in-progress': 'info',
	'in-review': 'warn'
};
const AGENT_DOT: Partial<Record<HomeAgent['state'], ProjectOverviewTask['dotColor']>> = {
	'needs-you': 'warn',
	working: 'info',
	idle: 'ok'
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

function norm(value: string | null | undefined): string {
	return (value ?? '').trim().toLowerCase();
}

function matchesProject(candidate: string | null | undefined, target: string): boolean {
	return Boolean(target) && norm(candidate) === norm(target);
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

function taskRows(
	live: HomeWorkProject | undefined,
	card: OverviewCard | undefined,
	projectName: string
): ProjectOverviewTask[] {
	if (live) {
		return live.rows
			.filter((row) => row.status !== 'done')
			.map((row) => ({
				id: row.key,
				title: row.title,
				quietLine: [projectName, row.model, row.state].filter(Boolean).join(' · '),
				dotColor: WORK_DOT[row.state]
			}));
	}
	return (card?.items ?? [])
		.filter((item) => item.status !== 'done')
		.map((item) => ({
			id: item.id,
			title: item.title,
			quietLine: [projectName, item.workLabel ?? item.status.replace('_', ' ')]
				.filter(Boolean)
				.join(' · '),
			dotColor: ITEM_DOT[item.status]
		}));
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

function jobRows(runs: HomeRun[], projectName: string): ProjectOverviewTask[] {
	const seen = new Set<string>();
	const result: ProjectOverviewTask[] = [];
	for (const job of runs) {
		if (!job.recurring || seen.has(job.id) || !matchesProject(job.agent, projectName)) continue;
		seen.add(job.id);
		result.push({
			id: 'job:' + job.id,
			title: job.title,
			quietLine: [job.scheduleText, job.paused ? 'Paused' : 'Active'].filter(Boolean).join(' · '),
			dotColor: job.paused ? undefined : 'ok'
		});
	}
	return result;
}

function agentRows(agents: HomeAgent[] | null, projectName: string): ProjectOverviewTask[] {
	return (agents ?? [])
		.filter(
			(agent) => matchesProject(agent.id, projectName) || matchesProject(agent.name, projectName)
		)
		.map((agent) => ({
			id: agent.id,
			title: agent.name,
			quietLine: [agent.model, agent.state].filter(Boolean).join(' · '),
			dotColor: AGENT_DOT[agent.state]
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
		tasks: taskRows(live, card, projectName),
		plansAndJobs: [...planRows(view.plans, projectName), ...jobRows(runs, projectName)],
		agents: agentRows(view.agents, projectName)
	};
}
