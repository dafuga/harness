// @harness-uid u_flgzwjdv5p
import type { ScopeKeys } from '../../models/networking-security/Sealed.types';
import type {
	AgentChatDelivery,
	AgentChatMessage,
	AgentChatTransport,
	SealedAgentChatRow
} from '../../utils/networking-security/sealedAgentChat.types';

export interface AgentChatCiphertextCache {
	/** Returns the newest rows first. A cache instance belongs to one account and scope. */
	read(chatId: string): Promise<SealedAgentChatRow[]>;
	/** Atomically upserts by message ID and keeps the most recent rows up to the limit. */
	merge(chatId: string, rows: SealedAgentChatRow[], limit: number): Promise<void>;
}

export interface AgentChatReaderOptions {
	source: AgentChatTransport;
	cache: AgentChatCiphertextCache;
	keysForEpoch: (epoch: number) => Promise<ScopeKeys | undefined>;
	/** Abort this instance when the device locks or the account changes. */
	signal: AbortSignal;
}

export interface OpenAgentChatRow extends AgentChatMessage {
	id: string;
	sequence: number;
	delivery?: AgentChatDelivery | null;
}

export interface OpenAgentChatPage {
	rows: OpenAgentChatRow[];
	more: boolean;
}

export interface OpenAgentChatThread {
	chatId: string;
	title: string;
	rows: OpenAgentChatRow[];
}

export interface AgentChatSearchMatch {
	chatId: string;
	title: string;
	row: OpenAgentChatRow;
}
