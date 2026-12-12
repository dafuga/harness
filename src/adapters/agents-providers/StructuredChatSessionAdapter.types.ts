// @harness-uid u_h6wxtx7qcc
import type {
	AgyChatSessionAdapterConfig,
	AgyProcess,
	ModelChatDelta
} from './AgyChatSessionAdapter.types';

export interface StructuredChatSessionAdapterConfig extends Omit<
	AgyChatSessionAdapterConfig,
	'spawn'
> {
	preflight?: (signal: AbortSignal) => Promise<string | undefined>;
	spawn: (command: string, args: string[], environment: Record<string, string>) => AgyProcess;
}
export interface ChatInvocation {
	child: AgyProcess;
	input: string;
	receive: (frame: unknown, emit: (delta: ModelChatDelta) => void) => void;
	reply: () => { id: string; text: string };
}
export type ChatLaunch = (
	text: string,
	id: string | undefined,
	signal: AbortSignal
) => ChatInvocation;
