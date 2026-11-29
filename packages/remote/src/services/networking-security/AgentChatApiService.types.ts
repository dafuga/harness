// @harness-uid u_vu3fax5ahm
import type { SealedAgentChatThread } from '../../utils/networking-security/sealedAgentChatThread.types';

export interface AgentChatApiOptions {
	origin: string;
	account: string;
	scope: string;
	device: string;
	signingKey: CryptoKey;
	fetcher: (url: string, init: RequestInit) => Promise<Response>;
	now: () => number;
}

export interface AgentChatApiRequest {
	method: 'GET' | 'POST' | 'PUT';
	body?: unknown;
}

export interface AgentChatThreadSummary extends SealedAgentChatThread {
	updatedAt: number;
	readSequence: number;
	unread: number;
}
