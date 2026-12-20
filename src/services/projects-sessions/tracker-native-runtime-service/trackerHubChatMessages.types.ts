// @harness-uid u_bl6xl2h4a3
import type { ModelChatSessionAdapter } from '../../../adapters/agents-providers/AgyChatSessionAdapter.types';
import type { TrackerChatSession } from '../../../repositories/projects-sessions/TrackerChatSessionRepository.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

export type ChatSessionAdapterFactory = (
	session: TrackerChatSession
) => ModelChatSessionAdapter | undefined;

export interface HubChatDelivery {
	store: TrackerPersistenceService;
	createAdapter: ChatSessionAdapterFactory;
	now?: () => number;
}

export interface HubChatDeliveryRunner {
	deliver(): Promise<void>;
	stop(sessionId: string): void;
}
