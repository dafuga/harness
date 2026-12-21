import type { HomeRun } from '../../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import type { ProjectOverviewTask } from '../../../../reports/src/lib/projects-sessions/hub-home/ProjectsFactory';
import { matchesProject } from '../../../../reports/src/lib/projects-sessions/hub-home/ProjectsFactory.nameMatch';

/** @pure A project's repeating jobs as overview rows, each once. */
export function jobOverviewRows(runs: HomeRun[], projectName: string): ProjectOverviewTask[] {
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
