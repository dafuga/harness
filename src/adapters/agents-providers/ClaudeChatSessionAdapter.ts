// @harness-uid u_lyyioxzixw
import type { ClaudeChatSessionAdapterConfig } from './ClaudeChatSessionAdapter.types';

export class ClaudeChatSessionAdapter {
	constructor(private readonly config: ClaudeChatSessionAdapterConfig = {}) {}

	connect(): string {
		return this.config.name ?? 'claude-chat-session';
	}
}

export type { ClaudeChatSessionAdapterConfig } from './ClaudeChatSessionAdapter.types';
