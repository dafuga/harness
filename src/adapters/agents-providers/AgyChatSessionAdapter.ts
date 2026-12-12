// @harness-uid u_322ulp4h7j
import { z } from 'zod';
import type {
	AgyChatSessionAdapterConfig,
	AgyProcess,
	AgyEvent,
	ModelChatDelta,
	ModelChatError,
	ModelChatSessionAdapter,
	ModelChatStatus,
	PendingTurn,
	UnsubscribeDelta
} from './AgyChatSessionAdapter.types';
export type {
	AgyChatSessionAdapterConfig,
	ModelChatDelta,
	ModelChatError,
	ModelChatSessionAdapter,
	ModelChatStatus
} from './AgyChatSessionAdapter.types';

import { conversation, watchAgyStream } from './agy-chat-session-adapter/watchAgyStream';

function failure(code: ModelChatError['code'], message: string): ModelChatError {
	return Object.assign(new Error(message), { code });
}

function agyArguments(config: AgyChatSessionAdapterConfig, id?: string): string[] {
	return [
		'--dangerously-skip-permissions',
		'--model',
		`${config.model}-${config.effort}`,
		'--settings',
		JSON.stringify({ useG1Credits: false, modelProvider: '' }),
		'--input-format',
		'stream-json',
		'--output-format',
		'stream-json',
		...(id ? ['--conversation', id] : [])
	];
}

/** A single process handles successive turns until it closes or a turn fails. */
export class AgyChatSessionAdapter implements ModelChatSessionAdapter {
	private child?: AgyProcess;
	private pending?: PendingTurn;
	private id?: string;
	private state: ModelChatStatus = 'idle';
	private readonly listeners = new Set<(delta: ModelChatDelta) => void>();

	constructor(private readonly config: AgyChatSessionAdapterConfig) {
		z.enum(['low', 'medium', 'high', 'xhigh', 'max']).parse(config.effort);
		this.id = conversation.optional().parse(config.conversationId);
		z.number().int().positive().max(2147483647).parse(config.timeoutMs);
		z.string()
			.regex(/^[a-zA-Z0-9][a-zA-Z0-9.-]*$/)
			.parse(config.model);
	}

	get conversationId(): string | undefined {
		return this.id;
	}
	get status(): ModelChatStatus {
		return this.state;
	}

	onDelta(listener: (delta: ModelChatDelta) => void): UnsubscribeDelta {
		if (this.state !== 'stopped') this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	sendTurn(text: string): Promise<string> {
		if (this.state === 'stopped') return Promise.reject(failure('stopped', 'Session stopped'));
		if (this.pending) return Promise.reject(failure('busy', 'Turn in progress'));
		this.state = 'responding';
		return new Promise((resolve, reject) => {
			const timer = setTimeout(
				() => this.abort(failure('timeout', 'Turn timed out')),
				this.config.timeoutMs
			);
			this.pending = { resolve, reject, timer };
			try {
				const child = this.child ?? this.start();
				child.stdin.write(JSON.stringify({ event: 'user', message: { content: text } }) + '\n');
			} catch {
				this.abort(failure('process', 'Cannot start or write to agy'));
			}
		});
	}

	stop(): void {
		this.state = 'stopped';
		this.listeners.clear();
		this.abort(failure('stopped', 'Session stopped'));
	}

	private start(): AgyProcess {
		const child = this.config.spawn('agy', agyArguments(this.config, this.id));
		this.child = child;
		const fail = (error: ModelChatError) => {
			if (this.child === child) this.abort(error);
		};
		watchAgyStream(
			child,
			this.id,
			(event) => {
				if (this.child === child) this.receive(event);
			},
			fail
		);
		return child;
	}

	private receive(event: AgyEvent): void {
		if (!this.pending) throw Error('No active turn');
		if (event.type === 'init') this.id = event.id;
		else if (event.type === 'result') {
			clearTimeout(this.pending.timer);
			this.pending.resolve(event.text);
			this.pending = undefined;
			this.state = 'idle';
		} else this.update(event);
	}

	private update(delta: ModelChatDelta): void {
		this.state = delta.type === 'tool' && delta.active ? 'tool' : 'responding';
		for (const listener of this.listeners) {
			try {
				listener(delta);
			} catch {
				this.abort(failure('observer', 'Delta listener failed'));
				break;
			}
		}
	}

	private abort(error: ModelChatError): void {
		const child = this.child;
		this.child = undefined;
		if (this.state !== 'stopped') this.state = 'idle';
		if (this.pending) {
			clearTimeout(this.pending.timer);
			this.pending.reject(error);
			this.pending = undefined;
		}
		if (error.code !== 'exit') child?.kill();
	}
}
