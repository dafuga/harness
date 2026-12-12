// @harness-uid u_7u3fr5i4rh
import type { TrackerChatProviderAdapterConfig } from './TrackerChatProviderAdapter.types';

export class TrackerChatProviderAdapter {
	constructor(private readonly config: TrackerChatProviderAdapterConfig = {}) {}

	connect(): string {
		return this.config.name ?? 'tracker-chat-provider';
	}
}

export type { TrackerChatProviderAdapterConfig } from './TrackerChatProviderAdapter.types';
