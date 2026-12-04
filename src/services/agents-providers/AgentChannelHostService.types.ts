// @harness-uid u_jxje5qp724
import type { PlatformAdapter } from '../../core/agents-providers/platformAdapter.types';
import type { AgentChannelRepository } from '../../repositories/agents-providers/AgentChannelRepository';
import type {
	AgentChannelOptions,
	AgentChannelReply,
	AgentChannelSource
} from './AgentChannelService.types';

export type AgentChannelDraftPublisher = (
	reply: AgentChannelReply & { draftId: string }
) => Promise<void>;

export interface AgentChannelHostPorts {
	sources: readonly AgentChannelSource[];
	adapter(source: AgentChannelSource): PlatformAdapter;
	answer: AgentChannelOptions['answer'];
	publishDraft: AgentChannelDraftPublisher;
}

export interface AgentChannelHostOptions {
	environment: 'development' | 'staging' | 'production';
	mock?: string;
	repository: AgentChannelRepository;
	findBinding: AgentChannelOptions['findBinding'];
	now(): number;
	log(message: string): void;
	live(): AgentChannelHostPorts;
	fixtures(): AgentChannelHostPorts;
}
