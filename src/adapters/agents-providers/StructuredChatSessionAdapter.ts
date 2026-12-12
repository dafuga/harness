// @harness-uid u_h6wxtx7qcc
import type { StructuredChatSessionAdapterConfig } from './StructuredChatSessionAdapter.types';

export class StructuredChatSessionAdapter {
	constructor(private readonly config: StructuredChatSessionAdapterConfig = {}) {}

	connect(): string {
		return this.config.name ?? 'structured-chat-session';
	}
}

export type { StructuredChatSessionAdapterConfig } from './StructuredChatSessionAdapter.types';
