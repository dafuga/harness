import type {
	AgentChannelHostOptions,
	AgentChannelHostPorts
} from '../../agents-providers/AgentChannelHostService.types';
type Ports = Omit<AgentChannelHostPorts, 'publishDraft'>;

export interface NativeAgentChannelOptions extends Pick<
	AgentChannelHostOptions,
	'environment' | 'findBinding' | 'log'
> {
	live(): Ports;
	fixtures(): Ports;
	itemForAgent(agentId: string): Promise<string>;
}
