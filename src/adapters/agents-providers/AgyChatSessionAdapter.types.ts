// @harness-uid u_322ulp4h7j
import type { EventEmitter } from 'node:events';
import type { Readable, Writable } from 'node:stream';

export type ModelChatDelta =
	| { type: 'text'; text: string }
	| { type: 'tool'; name: string; active: boolean };

export type UnsubscribeDelta = () => void;

export type ModelChatStatus = 'idle' | 'responding' | 'tool' | 'stopped';

export interface ModelChatSessionAdapter {
	readonly status: ModelChatStatus;
	readonly conversationId: string | undefined;
	/** One outstanding turn. Resolves to the complete reply, including already streamed text. */
	sendTurn(text: string): Promise<string>;
	/** Subscribe to incremental output until the returned function is called or the session stops. */
	onDelta(listener: (delta: ModelChatDelta) => void): UnsubscribeDelta;
	/** Permanently cancel this session. A new adapter may resume its conversation. */
	stop(): void;
}

export interface ModelChatError extends Error {
	code: 'observer' | 'busy' | 'stopped' | 'timeout' | 'protocol' | 'provider' | 'process' | 'exit';
	status?: string;
	exitCode?: number | null;
}

export interface AgyProcess extends EventEmitter {
	stdin: Writable;
	stdout: Readable;
	stderr: Readable;
	kill(): boolean;
}

export interface AgyChatSessionAdapterConfig {
	model: string;
	effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
	conversationId?: string;
	timeoutMs: number;
	/** The caller supplies a scoped process launcher. There is no implicit live fallback. */
	spawn: (command: string, args: string[]) => AgyProcess;
}

export interface PendingTurn {
	resolve: (text: string) => void;
	reject: (error: ModelChatError) => void;
	timer: ReturnType<typeof setTimeout>;
}

export type AgyEvent =
	| { type: 'init'; id: string }
	| { type: 'result'; text: string }
	| ModelChatDelta;
