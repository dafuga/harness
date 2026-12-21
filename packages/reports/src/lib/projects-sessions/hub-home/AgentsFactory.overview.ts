import type { HomeAgent } from './hubHome.types';
import type { ProjectOverviewTask } from './ProjectsFactory';
import { matchesProject } from './ProjectsFactory.nameMatch';

const AGENT_DOT: Partial<Record<HomeAgent['state'], ProjectOverviewTask['dotColor']>> = {
	'needs-you': 'warn',
	working: 'info',
	idle: 'ok'
};

/** @pure A project's agents as overview rows. */
export function agentOverviewRows(
	agents: HomeAgent[] | null,
	projectName: string
): ProjectOverviewTask[] {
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
