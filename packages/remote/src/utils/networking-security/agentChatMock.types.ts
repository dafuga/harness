// @harness-uid u_73gs2seb2p
import type { ScopeKeys } from '../../models/networking-security/Sealed.types';
import type { AgentChatMessage, AgentChatTransport } from './sealedAgentChat.types';

export interface AgentChatMockFixture {
	chatId: string;
	messages: AgentChatMessage[];
	reply: 'immediate' | 'queued' | 'offline' | 'refused';
}

export interface AgentChatMockOptions {
	production: boolean;
	keys: ScopeKeys;
	fixtures: AgentChatMockFixture[];
	log: (message: string) => void;
}

export interface AgentChatMockTransport extends AgentChatTransport {
	mode: 'mock';
}
