import type { DirectoryAgent } from '../../../components/projects-sessions/hub-home/hubPersonalAgentsProjection';
import type { AgentCardSource, ProjectedAgentCard } from './AgentsFactory.types';
import type { HomeOpenAsk } from './hubHome.types';
import type { HubScope } from './hubScope.types';

export type HomeSourceName = 'tasks' | 'reminders' | 'agents' | 'vault';

export interface HomeStatusChip {
	id: 'connection' | 'sync' | 'quota' | 'needs-you' | 'reminders' | 'active-tasks' | 'overview';
	label: string;
	tone: 'quiet' | 'attention';
	state: string;
	count?: number;
}

export interface HomeReminderEntry {
	id: string;
	title: string;
	at: string;
	area: string;
	context?: string;
}

export interface HomeReplyEntry {
	id: string;
	title: string;
	area: string;
	agentLabel: string;
}

export interface HomeRunningEntry {
	key: string;
	project: string;
	title: string;
	computer?: string | null;
}

export interface HomeAggregateSources {
	scope: HubScope;
	now: number;
	asks: readonly HomeOpenAsk[] | null;
	replies: readonly HomeReplyEntry[] | null;
	reminders: readonly HomeReminderEntry[] | null;
	agents: readonly DirectoryAgent[] | null;
	liveAgents: readonly AgentCardSource[] | null;
	running: readonly HomeRunningEntry[] | null;
	runningCount: number | null;
	taskCount: number | null;
	vaultPending?: number | null;
	connection?: 'connected' | 'offline';
	quotaLeft?: number | null;
}

export interface HomePageTile {
	id: HomeSourceName;
	label: string;
	number: number | null;
	status: string;
	target: HomeSourceName;
}

export interface HomeAggregateOverview {
	state: 'ready' | 'empty' | 'offline';
	asks: readonly HomeOpenAsk[];
	replies: readonly HomeReplyEntry[];
	entries: readonly HomeReminderEntry[];
	agents: readonly DirectoryAgent[];
	cards: readonly ProjectedAgentCard[];
	running: readonly HomeRunningEntry[];
	needs: number;
	due: number;
	taskCount: number | null;
	agentCount: number | null;
	runningAgentCount: number | null;
	reminderCount: number | null;
	runningCount: number | null;
	vaultPending: number | null;
	tiles: readonly HomePageTile[];
	statusChips: readonly HomeStatusChip[];
	unavailableSources: readonly HomeSourceName[];
}
