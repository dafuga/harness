// @harness-uid u_j4h5ydax5g
import type { AgentChannelRoom } from './agent-channel-management/agentChannelManagement.types';
import type {
	AgentChannelHostOptions,
	AgentChannelHostPorts
} from '../../agents-providers/AgentChannelHostService.types';
type Ports = Omit<AgentChannelHostPorts, 'publishDraft'>;

export interface NativeAgentChannelOptions extends Pick<
	AgentChannelHostOptions,
	'environment' | 'findBinding' | 'log'
> {
	rooms?: readonly AgentChannelRoom[];
	live(): Ports;
	fixtures(): Ports;
	itemForAgent(agentId: string): Promise<string>;
}
