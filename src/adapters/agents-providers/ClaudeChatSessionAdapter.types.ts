// @harness-uid u_lyyioxzixw
import type { StructuredChatSessionAdapterConfig } from './StructuredChatSessionAdapter.types';
export interface ClaudeChatSessionAdapterConfig extends StructuredChatSessionAdapterConfig {
	sessionId: string;
	preflight: NonNullable<StructuredChatSessionAdapterConfig['preflight']>;
}
