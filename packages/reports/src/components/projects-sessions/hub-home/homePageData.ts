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
	return missing ? null : value;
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
	const entries = mergedCalendarEntries(view, personal)
		.filter((e) => e.kind === 'reminder' && accepts(e.area) && Number.isFinite(Date.parse(e.at)))
		.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
	const due = entries.filter((e) => Date.parse(e.at) <= view.now).length;
	const agents = mergedAgentSummaries(view, personal).filter((a) => accepts(a.area));
	const projects = workProjects(live);
	const running = projects.flatMap((project) =>
		project.rows
			.filter((row) => row.state === 'running')
			.map((row) => ({ ...row, project: project.agent }))
	);
	const tasks = projects.reduce(
		(sum, p) => sum + p.counts.open + p.counts.in_progress + p.counts.blocked,
		0
	);
	const unavailable = missingPersonal(scope, personal);
	const missingWork = work && !live;
	const missingAgents = work && !view.agents;
	const personalTasks = (personal?.replyTasks ?? []).filter(
		(t) =>
			t.column !== 'done' &&
			accepts(personal?.agents.find((a) => a.id === t.agentId)?.scope ?? 'personal')
	);
	return {
		asks,
		replies,
		entries,
		due,
		agents,
		running,
		needs: asks.length + replies.length,
		taskCount: visibleCount(
			unavailable || missingWork,
			countTasks?.(view, personal, scope) ?? tasks + personalTasks.length
		),
		agentCount: visibleCount(unavailable || missingAgents, agents.length),
		reminderCount: visibleCount(unavailable || !view.reminders, entries.length),
		runningCount: visibleCount(
			missingWork,
			projects.reduce((sum, p) => sum + p.running, 0)
		)
	};
}
