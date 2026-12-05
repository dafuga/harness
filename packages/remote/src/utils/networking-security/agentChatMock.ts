// @harness-uid u_73gs2seb2p
import { SealedError } from '../../models/networking-security/SealedError';
import { openSealedAgentChat, sealedAgentChat } from './sealedAgentChat';
import type { AgentChatMockOptions, AgentChatMockTransport } from './agentChatMock.types';
import type {
	AgentChatMessagePage,
	AgentChatPageCursor,
	SealedAgentChatMessage
} from './sealedAgentChat.types';

const pageSize = 30;

type ChatRows = AgentChatMessagePage['messages'];

function appendRow(rows: ChatRows, message: SealedAgentChatMessage): number {
	const sequence = rows.length + 1;
	rows.push({ ...message, sequence });
	return sequence;
}

function readRows(rows: ChatRows, cursor: AgentChatPageCursor): AgentChatMessagePage {
	const page =
		'after' in cursor
			? rows.filter((message) => message.sequence > cursor.after)
			: rows.filter((message) => message.sequence < (cursor.before ?? Infinity)).reverse();
	return {
		messages: page.slice(0, pageSize).map((row) => ({ ...row })),
		more: page.length > pageSize
	};
}

/** Creates the network-free, sealed transport for deterministic chat fixtures. */
export async function agentChatMock(
	options: AgentChatMockOptions
): Promise<AgentChatMockTransport> {
	if (options.production) throw new SealedError('Agent chat MOCK mode is disabled in production.');
	const { keys, fixtures, log } = options;
	const chats = new Map(
		await Promise.all(
			fixtures.map(async (fixture) => {
				const sealed = await Promise.all(
					fixture.messages.map((message) => sealedAgentChat(keys, fixture.chatId, message))
				);
				const rows: ChatRows = [];
				for (const message of sealed) appendRow(rows, message);
				return [fixture.chatId, { rows, reply: fixture.reply }] as const;
			})
		)
	);
	log('MOCK agent chat: simulated replies and encrypted in-memory storage');

	return {
		mode: 'mock',
		async read(chatId, cursor = {}) {
			return readRows(chats.get(chatId)?.rows ?? [], cursor);
		},
		async append(record) {
			const chat = chats.get(record.chatId);
			if (!chat) throw new SealedError('MOCK conversation was not found.');
			const original = await openSealedAgentChat(keys, record.chatId, record);
			if (chat.reply === 'refused') throw new SealedError('MOCK: delivery refused.');
			const reply =
				chat.reply === 'immediate' && original.content.kind === 'you'
					? await sealedAgentChat(keys, record.chatId, {
							messageId: 'reply:' + record.id,
							at: original.at + 1,
							content: { kind: 'agent', text: 'Simulated reply' }
						})
					: null;
			const previous = chat.rows.find((row) => row.id === record.id);
			if (previous) return { sequence: previous.sequence };
			const sequence = appendRow(chat.rows, record);
			if (reply) appendRow(chat.rows, reply);
			return { sequence };
		}
	};
}
