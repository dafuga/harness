import type {
	HomeMessage,
	HomeChatStatus
} from '$reports/lib/projects-sessions/hub-home/homeChat.types';

/** instanceId is the exact computer#run, or the account-wide Chief of Staff inbox "cos". */
export interface ChatScope {
	readonly accountId: string;
	readonly instanceId: string;
	readonly target: 'agent' | 'task';
	readonly agentId: string;
	readonly itemId: string;
}

export interface ChatHistory {
	scope: ChatScope;
	messages: readonly HomeMessage[];
}

export interface ChatIntent {
	readonly scope: ChatScope;
	readonly id: string;
	readonly text: string;
}

export interface ChatDraft extends ChatIntent {
	readonly state: 'editing' | 'sending' | 'accepted' | 'failed';
}

export interface ChatDelivery {
	scope: ChatScope;
	id: string;
	status: HomeChatStatus;
}
