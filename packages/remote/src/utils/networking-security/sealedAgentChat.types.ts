// @harness-uid u_tmwnecp7dj
export type AgentChatContent =
	| { kind: 'you' | 'agent' | 'blocked' | 'finished' | 'divider'; text: string }
	| { kind: 'question'; text: string; choices: Array<{ id: string; label: string }> }
	| {
			kind: 'work';
			durationMs: number;
			reads: number;
			edits: number;
			commands: number;
			searches: number;
	  };

export interface AgentChatMessage {
	messageId: string;
	at: number;
	recipientDevice?: string;
	content: AgentChatContent;
}

export interface SealedAgentChatMessage {
	chatId: string;
	id: string;
	envelope: string;
}

export type AgentChatDelivery = 'queued' | 'delivered' | 'refused' | 'unconfirmed';

export interface SealedAgentChatRow extends SealedAgentChatMessage {
	sequence: number;
	delivery?: AgentChatDelivery | null;
}

export interface AgentChatMessagePage {
	messages: SealedAgentChatRow[];
	more: boolean;
}

export type AgentChatPageCursor = { before?: number } | { after: number };

export interface AgentChatTransport {
	read(chatId: string, cursor?: AgentChatPageCursor): Promise<AgentChatMessagePage>;
	append(message: SealedAgentChatMessage, target?: string): Promise<{ sequence: number }>;
}

export type AgentChatPayload = {
	kind: 'agent-chat-message';
	version: 1;
	chatId: string;
} & AgentChatMessage;
