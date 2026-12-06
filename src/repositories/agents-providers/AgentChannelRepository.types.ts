// @harness-uid u_faxbz2thne
import type { AgentChannelTurn } from '../../services/agents-providers/AgentChannelService.types';

export interface ClaimedAgentChannelTurn {
	turn: AgentChannelTurn;
	lease: string;
	answer: string | null;
}

export type ChannelDeliveryState = 'reserved' | 'sent' | 'failed' | 'unconfirmed';
