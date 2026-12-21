import type {
	HomeWorkProject,
	HomeWorkState
} from '../../../../reports/src/lib/projects-sessions/hub-home/homeLive.types';
import type { OverviewCard } from '../../../../reports/src/lib/projects-sessions/project-overview/projectOverview.types';
import type { ProjectOverviewTask } from '../../../../reports/src/lib/projects-sessions/hub-home/ProjectsFactory';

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
/** @pure A project's open tasks: live rows when connected, else its overview card. */
export function taskOverviewRows(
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
