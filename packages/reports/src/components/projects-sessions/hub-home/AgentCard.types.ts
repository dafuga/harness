import type { HomeAgent } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { MapSummary } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
import type { PersonalAgentSummary } from './personalAgents.types';

export type AgentCardProps = {
	map?: MapSummary;
	agent: PersonalAgentSummary;
	source?: Pick<HomeAgent, 'model' | 'machine' | 'state'>;
	open?: () => void;
	chat?: (trigger: HTMLElement) => void;
};
