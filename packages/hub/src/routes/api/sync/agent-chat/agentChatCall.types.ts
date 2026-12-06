// @harness-uid u_iqm6woueek
import type { SealedChainState } from '../../../../../../remote/src/models/networking-security/Sealed.types';
import type { SyncCall } from '../syncPolicy.types';

export interface AgentChatCall extends SyncCall {
	scope: string;
	chain: SealedChainState;
	body: unknown;
}

export interface AgentChatPageRow {
	sequence: number;
	message_id: string;
	chat_id: string;
	envelope: string;
	delivery: string | null;
}
