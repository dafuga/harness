// @harness-uid u_chatrepoaa
import type { ModelChatStatus } from '../../adapters/agents-providers/AgyChatSessionAdapter.types';

export type TrackerChatSessionRole = 'cos' | 'chat';
export type TrackerChatSessionProvider = 'agy' | 'claude' | 'codex';
export type TrackerChatSessionEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type TrackerChatSessionState = ModelChatStatus;

export interface TrackerChatSession {
	id: string;
	role: TrackerChatSessionRole;
	provider: TrackerChatSessionProvider;
	model: string;
	effort: TrackerChatSessionEffort;
	node: string;
	project: string | null;
	item_id: string;
	conversation_id: string | null;
	state: TrackerChatSessionState;
	created_at: string;
	updated_at: string;
}

export interface TrackerChatSessionFilter {
	role?: TrackerChatSessionRole;
	state?: TrackerChatSessionState;
	node?: string;
	project?: string;
}

export interface CreateTrackerChatSessionInput {
	id: string;
	role: TrackerChatSessionRole;
	provider: TrackerChatSessionProvider;
	model: string;
	effort: TrackerChatSessionEffort;
	node: string;
	project?: string | null;
	item_id: string;
	conversation_id?: string | null;
	state?: TrackerChatSessionState;
	now: string;
}

export interface TrackerChatSessionPatch {
	state?: TrackerChatSessionState;
	conversation_id?: string | null;
	updated_at: string;
}
