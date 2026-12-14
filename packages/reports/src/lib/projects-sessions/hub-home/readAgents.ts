// @harness-uid u_qgufwdiaz4
import type { TrackerSources } from '../project-overview/projectOverviewTracker.types';
import { projectOverviewSnapshot } from '../project-overview/projectOverviewSnapshot';
import { directAgentNames } from './homeDirectAgents';
import { buildHomeOpenAsks, withListedAsk } from './homeOpenAsks';
import { buildHomeAgents } from './homeTrackerAgents';
import { homeReadStamp } from './homeReadStamp';
import type { HomeAgentsRead, HomeReadResult } from './homeReads.types';

/** The agents operation: each project with what its sessions work on now. */
export async function readAgents(data: {
	sources: () => Promise<TrackerSources | null>;
	now: () => number;
}): Promise<HomeReadResult<HomeAgentsRead>> {
	const sources = await data.sources();
	if (!sources) return { status: 'unavailable' };
	const now = data.now();
	const overview = projectOverviewSnapshot(sources, now);
	const asks = buildHomeOpenAsks(sources.items);
	const agents = buildHomeAgents(overview, sources).map((agent) => ({
		...withListedAsk(agent, asks),
		name: directAgentNames[agent.id] ?? agent.name
	}));
	const total = overview.status === 'ready' ? overview.projects.length : agents.length;
	return { status: 'ready', ...homeReadStamp(sources.items, now), agents, total };
}
