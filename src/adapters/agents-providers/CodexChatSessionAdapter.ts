// @harness-uid u_cgcdu7guov
import type { CodexChatSessionAdapterConfig } from './CodexChatSessionAdapter.types';

export class CodexChatSessionAdapter {
	constructor(private readonly config: CodexChatSessionAdapterConfig = {}) {}

	connect(): string {
		return this.config.name ?? 'codex-chat-session';
	}
}

export type { CodexChatSessionAdapterConfig } from './CodexChatSessionAdapter.types';
