import type { DirectoryAgent } from '../../../components/projects-sessions/hub-home/hubPersonalAgentsProjection';
import type { HomeAgent } from './hubHome.types';

export type AgentsFactoryErrorCode = 'NO_AUTHORIZED_SESSIONS' | 'UNKNOWN_STATUS';
export type AgentStatusToken = 'running' | 'waiting' | 'blocked' | 'idle';
export type AgentsFactoryState = 'waiting' | 'running' | 'blocked' | 'idle' | 'ready' | 'failed';
export type AgentChatSurface = 'desktop-overlay' | 'phone-sheet';

export interface AgentsFactoryErrorShape {
	code: AgentsFactoryErrorCode;
	message: string;
}

export interface AgentSessionInput {
	id?: string | null;
	sessionId?: string | null;
	agentId?: string | null;
	currentTask?: string | null;
	current_task?: string | null;
	task?: string | null;
	title?: string | null;
	model?: string | null;
	modelId?: string | null;
	model_id?: string | null;
	status?: unknown;
	authorized?: boolean;
	canOpenChat?: boolean;
	openChatAllowed?: boolean;
	openChatTarget?: string | null;
	openChatLabel?: string | null;
	desktopDisplayName?: string | null;
	phoneDisplayName?: string | null;
}

export interface NormalizedAgentSession {
	id: string;
	currentTask: string | null;
	model: string | null;
	status: string;
	openChatTarget: string | null;
	openChatLabel: string;
	canOpenChat: boolean;
	desktopDisplayName?: string;
	phoneDisplayName?: string;
}

export interface FormattedAgentCard {
	id: string;
	sessionId: string;
	desktopDisplayName: string;
	phoneDisplayName: string;
	currentTask: string | null;
	model: string | null;
	status: string;
	openChatTarget: string | null;
	openChatLabel: string;
	canOpenChat: boolean;
}

export interface ClassifiedAgentCard extends FormattedAgentCard {
	statusToken: AgentStatusToken;
}

export interface ChatHandoffPayload {
	id: string;
	sessionId: string;
	displayName: string;
	surface: AgentChatSurface;
	presentation: 'bottom-right-overlay' | 'full-screen-sheet';
	target: string;
	label: string;
}

export interface AgentsFactoryInput {
	sessions: readonly AgentSessionInput[] | null | undefined;
	surface?: AgentChatSurface;
}

export interface AgentsFactoryResult {
	state: 'ready' | 'failed';
	overallStatus?: AgentStatusToken;
	agentCards: readonly ClassifiedAgentCard[];
	handoffPayloads: readonly ChatHandoffPayload[];
	error?: AgentsFactoryErrorShape;
}

export type AgentCardSource = Pick<HomeAgent, 'id' | 'state' | 'machine' | 'model'> & {
	itemId?: string | null;
	since?: string;
};

export type ProjectedAgentSource = Omit<AgentCardSource, 'id'> & { id?: string };

export interface ProjectedAgentCard {
	agent: DirectoryAgent;
	source?: ProjectedAgentSource;
	actionable: boolean;
	stale: boolean;
	lastSeenAt: string | null;
}

export interface AgentCardsSummary {
	total: number;
	running: number;
	ready: number;
	offline: number;
	needs: number;
	label: string;
}

export interface ProjectAgentCardsOptions {
	now?: number;
	maxAgeMs?: number;
}
