// @harness-uid u_h6wxtx7qcc
import type { EventEmitter } from 'node:events';
import { z } from 'zod';
import type {
	ModelChatDelta,
	ModelChatError,
	ModelChatSessionAdapter,
	ModelChatStatus,
	UnsubscribeDelta
} from './AgyChatSessionAdapter.types';
import type {
	ChatInvocation,
	ChatLaunch,
	StructuredChatSessionAdapterConfig
} from './StructuredChatSessionAdapter.types';

function failure(code: ModelChatError['code'], status?: string): ModelChatError {
	return Object.assign(new Error('Chat turn failed (' + code + ')'), { code, status });
}

export function providerFailure(detail: string): ModelChatError {
	if (/rate.?limit|quota|usage limit|429|credits|hit your limit/i.test(detail))
		return failure('provider', 'quota');
	if (/auth|sign.?in|log.?in|401|not logged|api.key/i.test(detail))
		return failure('provider', 'auth');
	return failure('provider', 'failed');
}

function protocolError(error: unknown) {
	return error instanceof Error && 'code' in error && error.code === 'provider'
		? (error as ModelChatError)
		: failure('protocol');
}

function exitFailure(diagnostic: string, exitCode: number | null) {
	const problem = providerFailure(diagnostic);
	return Object.assign(problem.status === 'failed' ? failure('exit') : problem, { exitCode });
}

function watch(
	turn: ChatInvocation,
	signal: AbortSignal,
	emit: (delta: ModelChatDelta) => void,
	done: (error?: ModelChatError) => void
) {
	const { child } = turn;
	let buffer = '',
		diagnostic = '';
	function read(chunk: string, final = false) {
		if (signal.aborted) return;
		try {
			const lines = (buffer + chunk).split('\n');
			buffer = final ? '' : lines.pop()!;
			if (buffer.length > 4 * 1024 * 1024) throw Error();
			for (const line of lines)
				if (line.trim() && !signal.aborted) turn.receive(JSON.parse(line), emit);
		} catch (error) {
			done(protocolError(error));
		}
	}
	const streams: EventEmitter[] = [child, child.stdin, child.stdout, child.stderr];
	for (const stream of streams) stream.on('error', () => done(failure('process')));
	child.stdout.setEncoding('utf8').on('data', (chunk: string) => read(chunk));
	child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
		diagnostic = (diagnostic + chunk).slice(-4096);
	});
	child.once('close', (exitCode: number | null) => {
		if (signal.aborted) return;
		read('', true);
		if (exitCode === 0) {
			done();
			return;
		}
		done(exitFailure(diagnostic, exitCode));
	});
	child.stdin.end(turn.input);
}

export class StructuredChatSessionAdapter implements ModelChatSessionAdapter {
	private state: ModelChatStatus = 'idle';
	private id?: string;
	private cancel?: () => void;
	private readonly listeners = new Set<(delta: ModelChatDelta) => void>();
	constructor(
		private readonly config: StructuredChatSessionAdapterConfig,
		private readonly launch: ChatLaunch
	) {
		this.id = z.string().uuid().optional().parse(config.conversationId);
		z.number().int().positive().max(2147483647).parse(config.timeoutMs);
		z.string()
			.regex(/^[a-zA-Z0-9][a-zA-Z0-9.-]*$/)
			.parse(config.model);
		z.enum(['low', 'medium', 'high', 'xhigh', 'max']).parse(config.effort);
	}
	get status(): ModelChatStatus {
		return this.state;
	}
	get conversationId(): string | undefined {
		return this.id;
	}
	onDelta(listener: (delta: ModelChatDelta) => void): UnsubscribeDelta {
		if (this.state !== 'stopped') this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}
	stop(): void {
		this.state = 'stopped';
		this.listeners.clear();
		this.cancel?.();
	}
	sendTurn(text: string): Promise<string> {
		if (this.state === 'stopped') return Promise.reject(failure('stopped'));
		if (this.cancel) return Promise.reject(failure('busy'));
		this.state = 'responding';
		return new Promise((resolve, reject) => {
			const controller = new AbortController();
			const timer = setTimeout(() => finish(failure('timeout')), this.config.timeoutMs);
			let turn: ChatInvocation | undefined;
			const finish = (error?: ModelChatError) => {
				if (controller.signal.aborted) return;
				clearTimeout(timer);
				controller.abort();
				this.cancel = undefined;
				if (this.state !== 'stopped') this.state = 'idle';
				if (error) {
					reject(error);
					if (error.code !== 'exit') turn?.child.kill();
				} else {
					try {
						const reply = turn!.reply();
						this.id = reply.id;
						resolve(reply.text);
					} catch {
						reject(failure('protocol'));
					}
				}
			};
			this.cancel = () => finish(failure('stopped'));
			this.start(text, controller.signal, (started) => {
				turn = started;
				watch(started, controller.signal, (delta) => this.notify(delta, finish), finish);
			}).catch((error) => finish(error?.code === 'provider' ? error : failure('process')));
		});
	}
	private async start(text: string, signal: AbortSignal, accept: (turn: ChatInvocation) => void) {
		if (this.config.preflight) {
			const issue = await this.config.preflight(signal);
			if (issue) throw failure('provider', issue);
		}
		if (!signal.aborted) accept(this.launch(text, this.id, signal));
	}
	private notify(delta: ModelChatDelta, finish: (error: ModelChatError) => void) {
		if (!this.cancel) return;
		this.state = delta.type === 'tool' && delta.active ? 'tool' : 'responding';
		for (const listener of this.listeners) {
			try {
				listener(delta);
			} catch {
				finish(failure('observer'));
				break;
			}
		}
	}
}
