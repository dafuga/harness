// @harness-uid u_e5gygypayp
/**
 * Types for the Personal agents surfaces: the agent cards, the new-agent dialog, the agent detail
 * page, and the dialogs for giving an agent a tool or a channel.
 *
 * HubScope and HubArea are defined here until the scope-shell batch lands its own module; both
 * shapes match the Work/Personal/Both switch in the PR 632 designs.
 */

export type HubScope = 'work' | 'personal' | 'both';
export type HubArea = 'work' | 'personal';

/** The chip tone: `needs` for what waits on you, `working` while it runs, `quiet` when it is someone else's move. */
export type AgentStatusTone = 'needs' | 'working' | 'quiet';

export interface AgentStatus {
	label: string;
	tone: AgentStatusTone;
}

/** One agent as the Agents list shows it. */
export interface PersonalAgentSummary {
	id: string;
	name: string;
	area: HubArea;
	status: AgentStatus;
	/** The line under the name, e.g. "He played Bf5". */
	activity: string;
	/** e.g. "follows Dad" or "follows 3 people"; empty when the agent follows nobody. */
	followsLabel: string;
}

export type PersonalToolKind =
	| 'imessage'
	| 'email'
	| 'whatsapp'
	| 'telegram'
	| 'slack'
	| 'calendar'
	| 'photos';

/** Which chats a read tool may see: only the followed people's, or all of them. */
export type ToolReadScope = 'followed' | 'all';

export type ChannelPlatform = 'slack' | 'telegram' | 'messenger';

/** `mention-only` answers when it is mentioned; `read-along` reads the chat and answers when it can help. */
export type ChannelBehavior = 'mention-only' | 'read-along';

export interface AgentPerson {
	id: string;
	name: string;
}

export interface AgentChannel {
	id: string;
	title: string;
	/** e.g. "Telegram group · 4 people · answers when mentioned". */
	detail: string;
}

export interface AgentTask {
	id: string;
	title: string;
	/** e.g. "He played Bf5 at 18:31" or "Due Sat 12 Dec". */
	meta: string;
	status: AgentStatus;
}

export interface AgentTool {
	kind: PersonalToolKind;
	title: string;
	/** e.g. "Reads messages with Dad". */
	detail: string;
	connected: boolean;
}

/** Everything the agent detail page shows about one agent. */
export interface PersonalAgentDetail extends PersonalAgentSummary {
	instructions: string;
	follows: AgentPerson[];
	channels: AgentChannel[];
	tasks: AgentTask[];
	tools: AgentTool[];
}

export interface CreatePersonalAgentInput {
	name: string;
	area: HubArea;
	instructions: string;
	/** Names of the people the agent follows; may be empty. */
	follows: string[];
	tools: PersonalToolKind[];
}

/** What the New agent dialog holds while it is being filled in. */
export interface NewAgentDraft {
	name: string;
	area: HubArea;
	instructions: string;
	follows: string[];
	tools: PersonalToolKind[];
}

export interface AddAgentToolInput {
	tool: PersonalToolKind;
	readScope: ToolReadScope;
}

export interface AvailableChannelOption {
	id: string;
	platform: ChannelPlatform;
	name: string;
	/** e.g. "9 people". */
	detail: string;
	/** The agent is already in this group, so it cannot be added again. */
	joined: boolean;
}

/** What the Add to channel dialog holds while it is being filled in. */
export interface ChannelDraft {
	platform: ChannelPlatform;
	channelId: string | null;
	behavior: ChannelBehavior;
}

export interface AddAgentChannelInput {
	channelId: string;
	platform: ChannelPlatform;
	behavior: ChannelBehavior;
}
