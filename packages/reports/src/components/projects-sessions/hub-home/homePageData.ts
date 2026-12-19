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
export function homePageData(
	view: HomeView,
	personal: PersonalWorkspaceSnapshot | null,
	scope: HubScope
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
	const tasks = total(
		projects.flatMap((p) => [p.counts?.open, p.counts?.in_progress, p.counts?.blocked])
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
		taskCount: combinedTasks(tasks, personalTasks.length, unavailable || missingWork),
		agentCount: visibleCount(unavailable || missingAgents, agents.length),
		reminderCount: visibleCount(unavailable || !view.reminders, entries.length),
		runningCount: missingWork ? null : total(projects.map((p) => p.running))
	};
}
