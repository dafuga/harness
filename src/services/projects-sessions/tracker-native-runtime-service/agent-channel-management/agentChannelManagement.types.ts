// @harness-uid u_hozi22njly
import type { AgentChannelBinding } from '../../../agents-providers/AgentChannelService.types';
import type { agentChannelManagement } from './agentChannelManagement';

export interface AgentChannelRoom {
	binding: AgentChannelBinding;
	name: string;
	installation: string;
	agentIds: readonly string[];
	initiallyConnected: boolean;
}

export interface AgentChannelChange {
	roomId: string;
	revision: string;
}

export type AgentChannelManagement = ReturnType<typeof agentChannelManagement>;
