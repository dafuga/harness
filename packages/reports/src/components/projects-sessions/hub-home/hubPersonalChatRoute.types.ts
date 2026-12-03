import type { OpenHomeSection } from '$reports/lib/projects-sessions/hub-home/hubHome.types';

/** Where an agent card's chat can open on one page. */
export interface AgentChatRoutes {
	/** Agents the linked computers report; their chat is the real one. */
	liveIds: ReadonlySet<string>;
	/** Opens the Chief of Staff chat; left out on a page that does not mount it. */
	chief?: (trigger: HTMLElement) => void;
	/** The chat dock of the app shell, when the page has one. */
	dock: { available: boolean; open(agentId: string): void };
	/** Opens a Home section, used for the Agents view on a chosen agent. */
	open: OpenHomeSection;
	/** Opens the stored chat of a person or personal agent. */
	stored: (agentId: string) => void;
}
