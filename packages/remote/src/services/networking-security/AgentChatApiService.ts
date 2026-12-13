// @harness-uid u_vu3fax5ahm
import { SealedError } from '../../models/networking-security/SealedError';
import { agentChatProof } from '../../utils/networking-security/agentChatProof';
import type {
	AgentChatDelivery,
	AgentChatMessagePage,
	AgentChatPageCursor,
	AgentChatTransport,
	SealedAgentChatMessage
} from '../../utils/networking-security/sealedAgentChat.types';
import type { SealedAgentChatThread } from '../../utils/networking-security/sealedAgentChatThread.types';
import type {
	AgentChatApiOptions,
	AgentChatApiRequest,
	AgentChatThreadSummary
} from './AgentChatApiService.types';

const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
const acceptedScope = /^[A-Za-z0-9_-]{22}$/;
const acceptedId = /^[A-Za-z0-9_-]{43}$/;

function opaquePath(id: string): string {
	if (!acceptedId.test(id)) throw new SealedError('Invalid opaque chat identifier.');
	return '/' + id;
}

function cursorQuery(cursor: AgentChatPageCursor) {
	if ('after' in cursor) return '?after=' + encodeURIComponent(cursor.after);
	return cursor.before === undefined ? '' : '?before=' + encodeURIComponent(cursor.before);
}

/** The signed device API for ciphertext-only chat records. */
export class AgentChatApiService implements AgentChatTransport {
	readonly mode = 'live';
	private readonly base: string;

	constructor(private readonly options: AgentChatApiOptions) {
		const url = new URL(options.origin);
		const secure =
			url.protocol === 'https:' || (url.protocol === 'http:' && localHosts.has(url.hostname));
		if (!secure || url.origin !== options.origin || !acceptedScope.test(options.scope))
			throw new SealedError('Invalid sealed chat origin or scope.');
		this.base = '/api/sync/v1/chats/' + options.scope;
	}

	async threads() {
		const result = await this.json<{ chats: AgentChatThreadSummary[] }>('', { method: 'GET' });
		return result.chats;
	}

	read(chatId: string, cursor: AgentChatPageCursor = {}): Promise<AgentChatMessagePage> {
		return this.json(opaquePath(chatId) + cursorQuery(cursor), { method: 'GET' });
	}

	append(message: SealedAgentChatMessage, target?: string): Promise<{ sequence: number }> {
		return this.json(opaquePath(message.chatId), {
			method: 'POST',
			body: { envelope: message.envelope, target }
		});
	}

	putThread(thread: SealedAgentChatThread): Promise<{ chatId: string; revision: number }> {
		return this.json(opaquePath(thread.chatId), {
			method: 'PUT',
			body: { envelope: thread.envelope }
		});
	}

	markRead(chatId: string, sequence: number): Promise<{ readSequence: number }> {
		return this.json(opaquePath(chatId) + '/read', { method: 'POST', body: sequence });
	}

	outbox(): Promise<AgentChatMessagePage> {
		return this.json('/outbox', { method: 'GET' });
	}

	acknowledge(
		id: string,
		status: Exclude<AgentChatDelivery, 'queued'>
	): Promise<{ delivery: string }> {
		return this.json('/outbox' + opaquePath(id), { method: 'PUT', body: { status } });
	}

	private async json<T>(tail: string, options: AgentChatApiRequest): Promise<T> {
		const { account, device, signingKey, now, origin, fetcher } = this.options;
		const path = this.base + tail;
		const method = options.method;
		const body = options.body === undefined ? '' : JSON.stringify(options.body);
		const proof = await agentChatProof({ account, device, method, path, body }, signingKey, now());
		const response = await fetcher(origin + path, {
			method,
			headers: {
				'Content-Type': 'application/json',
				'X-Harness-Device': device,
				'X-Harness-Chat-Proof': proof
			},
			...(body && { body }),
			credentials: 'same-origin',
			cache: 'no-store',
			redirect: 'error'
		});
		if (!response.ok) {
			await response.body?.cancel();
			throw new SealedError('Agent chat request failed (' + response.status + ').');
		}
		return (await response.json()) as T;
	}
}
