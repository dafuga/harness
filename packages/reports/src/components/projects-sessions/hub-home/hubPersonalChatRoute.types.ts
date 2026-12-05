// @harness-uid u_xrmnljddo3
// @harness-uid u_pchatr01ty
import type { OpenHomeCosChat } from './hubHomeChatContext.types';
import type { OpenHomeSection } from './hubHomeView.types';

export interface AgentChatRoutes {
	liveIds: ReadonlySet<string>;
	chief?: OpenHomeCosChat;
	dock: { readonly available: boolean; open(agentId: string): void };
	open: OpenHomeSection;
	stored(agentId: string): void;
}
