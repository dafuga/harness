import type { DirectoryAgent } from './hubPersonalAgentsProjection';
import type { HomeAgent } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { HomeView } from './hubHomeView.types';
import type { PersonalWorkspaceSnapshot } from './hubPersonalWorkspace.types';
import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
import {
	mergedAgentSummaries,
	mergedCalendarEntries,
	buildReplyPairs
} from './hubPersonalWorkspace';

function missingPersonal(scope: HubScope, personal: PersonalWorkspaceSnapshot | null) {
	return scope !== 'work' && !personal;
}
function visibleCount(missing: boolean, value: number) {
	return missing || !Number.isSafeInteger(value) || value < 0 ? null : value;
}
function combinedTasks(work: number | null, personal: number, missing: boolean) {
	return work === null ? null : visibleCount(missing, work + personal);
}
function total(counts: number[]) {
	if (counts.some((n) => visibleCount(false, n) === null)) return null;
	return visibleCount(
		false,
		counts.reduce((sum, n) => sum + n, 0)
	);
}

function workOverview(view: HomeView, work: boolean) {
	return work && view.trackerConnected ? view.computers?.snapshot?.liveOverview : null;
}

function workProjects(live: ReturnType<typeof workOverview>) {
	return live?.projects ?? [];
}
export const homeTaskCounter = Symbol('homeTaskCounter');
export type HomeTaskCounter = (
	view: HomeView,
	personal: PersonalWorkspaceSnapshot | null,
	scope: HubScope
) => number;

function scopedPersonalTasks(
	personal: PersonalWorkspaceSnapshot | null,
	accepts: (area: string) => boolean
) {
	return (personal?.replyTasks ?? []).filter(
		(t) =>
			t.column !== 'done' &&
			accepts(personal?.agents.find((a) => a.id === t.agentId)?.scope ?? 'personal')
	);
}

function workRunningRows(projects: ReturnType<typeof workProjects>) {
	return projects.flatMap((project) =>
		project.rows
			.filter((row) => row.state === 'running')
			.map((row) => ({ ...row, project: project.agent }))
	);
}

function isPersonalUnavailable(
	view: HomeView,
	personal: PersonalWorkspaceSnapshot | null,
	scope: HubScope
) {
	// Native Both reads its entire board from the linked computer. Private tasks stay in Personal.
	return (
		missingPersonal(scope, personal) &&
		!(view.native && view.computers?.snapshot && scope === 'both')
	);
}

function mergedReminders(
	view: HomeView,
	personal: PersonalWorkspaceSnapshot | null,
	accepts: (area: string) => boolean
) {
	return mergedCalendarEntries(view, personal)
		.filter((e) => e.kind === 'reminder' && accepts(e.area) && Number.isFinite(Date.parse(e.at)))
		.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

function resolvedTaskCount(input: {
	view: HomeView;
	personal: PersonalWorkspaceSnapshot | null;
	scope: HubScope;
	countTasks: HomeTaskCounter | undefined;
	tasks: number | null;
	personalTasks: number;
	missing: boolean;
}) {
	return combinedTasks(
		input.countTasks?.(input.view, input.personal, input.scope) ?? input.tasks,
		input.countTasks ? 0 : input.personalTasks,
		input.missing
	);
}

export function homePageData(
	view: HomeView,
	personal: PersonalWorkspaceSnapshot | null,
	scope: HubScope,
	countTasks?: HomeTaskCounter
) {
	const work = scope !== 'personal';
	const live = workOverview(view, work);
	const accepts = (area: string) => scope === 'both' || scope === area;
	const asks = work ? view.openAsks : [];
	const replies = buildReplyPairs(personal).filter(
		(p) => accepts(p.area) && p.draft.status === 'draft'
	);
	const entries = mergedReminders(view, personal, accepts);
	const due = entries.filter((e) => Date.parse(e.at) <= view.now).length;
	const agents = mergedAgentSummaries(view, personal).filter((a) => accepts(a.area));
	const cards = visibleAgentCards(agents, view.agents);
	const projects = workProjects(live);
	const running = workRunningRows(projects);
	const tasks = total(
		projects.flatMap((p) => [p.counts?.open, p.counts?.in_progress, p.counts?.blocked])
	);
	const unavailable = isPersonalUnavailable(view, personal, scope);
	const missingWork = work && !live;
	const missingAgents = unavailable || (work && !view.agents);
	const personalTasks = scopedPersonalTasks(personal, accepts);
	return {
		asks,
		replies,
		entries,
		due,
		agents,
		running,
		needs: asks.length + replies.length,
		taskCount: resolvedTaskCount({
			view,
			personal,
			scope,
			countTasks,
			tasks,
			personalTasks: personalTasks.length,
			missing: unavailable || missingWork
		}),
		agentCount: visibleCount(missingAgents, cards.length),
		agentCards: cards,
		reminderCount: visibleCount(unavailable || !view.reminders, entries.length),
		runningCount: missingWork ? null : total(projects.map((p) => p.running))
	};
}

export type AgentSources =
	| readonly (Pick<HomeAgent, 'id' | 'state' | 'machine' | 'model'> & {
			itemId?: string | null;
	  })[]
	| null;

/** The Home tile and destination use the same filtered rows and direct-session permissions. */
export function visibleAgentCards(agents: readonly DirectoryAgent[], live: AgentSources) {
	const directory =
		agents.find((agent) => agent.area === 'work' && agent.directory)?.directory ?? [];
	const rows = new Map(directory.map((row) => [row.agent.id, row]));
	const direct = agents.map((agent) => {
		const row = rows.get(agent.id);
		rows.delete(agent.id);
		const listed = live?.find((entry) => entry.id === agent.id && agent.area === 'work');
		return {
			agent: row && listed ? { ...row.agent, name: agent.name } : agent,
			source: listed ? (row?.source ?? listed) : undefined,
			actionable: !row || Boolean(listed)
		};
	});
	for (const { id } of live ?? []) rows.delete(id);
	const folded = [...rows.values()].map((row) => ({ ...row, actionable: false }));
	return [...direct, ...folded];
}

export type HomePageState = 'loading' | 'unavailable' | 'empty' | 'ready';
type HomePageStateInput = {
	loading: boolean;
	view: HomeView;
	personal: PersonalWorkspaceSnapshot | null;
	scope: HubScope;
	data: ReturnType<typeof homePageData>;
	vaultPending?: number;
};

function hasHomeItems(data: HomePageStateInput['data'], vaultPending = 0) {
	return (
		data.needs > 0 ||
		data.running.length > 0 ||
		data.entries.length > 0 ||
		data.agentCards.length > 0 ||
		vaultPending > 0
	);
}

function isHomeUnavailable({ view, scope, data }: HomePageStateInput) {
	if (scope === 'personal' || view.overview?.status !== 'unavailable') return false;
	return data.taskCount === null && data.reminderCount === null && data.runningCount === null;
}

function isWorkEmpty({ view, scope, data }: HomePageStateInput) {
	if (scope === 'personal') return true;
	if (!view.trackerConnected || (data.runningCount !== 0 && data.runningCount !== null)) return false;
	if (data.taskCount === 0) return true;
	return data.taskCount === null && view.overview?.status === 'ready' && !view.overview.projects.length;
}

export function homePageState(input: HomePageStateInput): HomePageState {
	if (input.loading) return 'loading';
	if (hasHomeItems(input.data, input.vaultPending)) return 'ready';
	if (isHomeUnavailable(input)) return 'unavailable';
	if (isWorkEmpty(input) && (input.scope === 'work' || input.personal !== null)) return 'empty';
	return 'ready';
}
