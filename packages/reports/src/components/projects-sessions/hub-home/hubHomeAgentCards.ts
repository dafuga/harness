// @harness-uid u_unrfdxxkfi
import type {
	HomeAgent,
	HomeAgentState
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';

const order: HomeAgentState[] = ['needs-you', 'working', 'idle', 'offline'];
export const chiefId = 'cos';

/** @pure Agents for Home: Chief of Staff first, then whoever needs Daniel, working, idle, offline. */
export function orderedAgents(agents: HomeAgent[]): HomeAgent[] {
	const rank = (agent: HomeAgent) => (agent.id === chiefId ? -1 : order.indexOf(agent.state));
	return agents
		.map((agent, index) => ({ agent, index }))
		.sort((a, b) => rank(a.agent) - rank(b.agent) || a.index - b.index)
		.map((entry) => entry.agent);
}

/** @pure The count beside the Agents heading, such as "4 · 1 needs you · 2 working". */
export function agentsSummary(agents: HomeAgent[]): string {
	const tally = (state: HomeAgentState) => agents.filter((agent) => agent.state === state).length;
	const asking = tally('needs-you');
	const working = tally('working');
	return [
		String(agents.length),
		asking ? `${asking} ${asking === 1 ? 'needs' : 'need'} you` : '',
		working ? `${working} working` : ''
	]
		.filter(Boolean)
		.join(' · ');
}
