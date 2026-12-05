// @harness-uid u_xwjzygysjm
import type { PlatformAuditEvent } from '../../core/agents-providers/platformAdapter.types';

export interface TelegramTransport {
	/** Runs inside a trusted installation-scoped transport. Returns the Bot API result only. */
	call(
		method: 'getMe' | 'getUpdates' | 'sendMessage',
		body: Readonly<Record<string, unknown>>,
		signal: AbortSignal
	): Promise<unknown>;
}

export interface TelegramAdapterConfig {
	installationId: string;
	botId: string;
	botUsername: string;
	channels: readonly string[];
	transport: TelegramTransport;
	audit(event: PlatformAuditEvent): Promise<void>;
}
