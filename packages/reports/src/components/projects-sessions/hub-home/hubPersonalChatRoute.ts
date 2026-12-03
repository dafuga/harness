// @harness-uid u_xrmnljddo3
// @harness-uid u_pchatr01ct
import { chiefId } from './hubHomeAgentCards';
import type { AgentChatRoutes } from './hubPersonalChatRoute.types';

/**
 * Opens the chat that really reaches an agent. A live agent uses the same chats as Home: the
 * Chief of Staff chat, the chat dock, or the Agents view on a page with neither. Only a stored
 * person or personal agent opens the stored chat overlay.
 */
export function routeAgentChat(
	agentId: string,
	trigger: HTMLElement | undefined,
	routes: AgentChatRoutes
): void {
	if (!routes.liveIds.has(agentId)) routes.stored(agentId);
	else if (agentId === chiefId && routes.chief && trigger) routes.chief(trigger);
	else if (agentId !== chiefId && routes.dock.available) routes.dock.open(agentId);
	else routes.open('agents', agentId);
}
