// @harness-uid u_ywjlop2os6
import type { PlatformEvent } from '../../core/agents-providers/platformAdapter.types';
import type { TrackerOutgoingMessage } from '../../repositories/projects-sessions/TrackerOutgoingDraftRepository.types';

export interface AgentChannelSource {
	platform: 'slack' | 'telegram';
	installationId: string;
}

export interface AgentChannelQuietHours {
	start: number;
	end: number;
	timeZone: string;
}

export interface AgentChannelBinding extends AgentChannelSource {
	id: string;
	revision: number;
	channelId: string;
	agentId: string;
	account: string;
	senderIds: readonly string[];
	replyMode: 'review' | 'auto';
	quiet?: AgentChannelQuietHours;
}

export interface AgentChannelTurn extends AgentChannelSource {
	id: string;
	bindingId: string;
	bindingRevision: number;
	agentId: string;
	conversationId: string;
	event: PlatformEvent;
	threadId?: string;
}

export interface AgentChannelReply extends AgentChannelSource {
	id: string;
	bindingId: string;
	bindingRevision: number;
	originMessageId: string;
	agentId: string;
	senderId: string;
	message: TrackerOutgoingMessage;
}

export interface AgentChannelOptions {
	findBinding(
		scope: AgentChannelSource & { channelId: string }
	): Promise<AgentChannelBinding | undefined>;
	/** Insert by turn ID without replacing previously accepted content. */
	enqueue(turn: AgentChannelTurn): Promise<void>;
	/** Resolve the selected agent's answer idempotently by turn ID. */
	answer(turn: AgentChannelTurn, signal: AbortSignal): Promise<string>;
	/** Persist an idempotent Tracker draft with immutable reply coordinates. */
	draft(reply: AgentChannelReply): Promise<void>;
	/** Reauthorize and reserve once by reply ID before attempting external delivery. */
	autoReply(reply: AgentChannelReply): Promise<void>;
	now(): number;
}
