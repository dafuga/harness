import { measureWorkload } from '../../../../../test/support/measureWorkload';
import { afterEach, expect, test, vi } from 'vitest';
import { agentChatMock } from '../../../src/utils/networking-security/agentChatMock';
import {
	openSealedAgentChat,
	sealedAgentChat,
	sealedAgentChatId
} from '../../../src/utils/networking-security/sealedAgentChat';
import type { AgentChatMessage } from '../../../src/utils/networking-security/sealedAgentChat.types';
import {
	newScopeKeys,
	sealedScopeKeys
} from '../../../src/utils/networking-security/sealedScopeKeys';

afterEach(() => vi.unstubAllGlobals());

const at = 1_795_973_000_000;
const sender: AgentChatMessage = {
	messageId: 'an-owner-message',
	at,
	content: { kind: 'you', text: 'Check the result.' }
};

async function fixture() {
	const keys = await sealedScopeKeys(newScopeKeys());
	const chatId = await sealedAgentChatId(keys, 'fixture');
	return { keys, chatId, log: vi.fn() };
}

test('mock chat is sealed, pages in both directions, dedupes retries and replies without network', () =>
	measureWorkload(
		'remote.function.networking-security-agent-chat-mock',
		'200-row-mock-chat',
		async () => {
			const network = vi.fn(() => {
				throw new Error('Unexpected network');
			});
			vi.stubGlobal('fetch', network);
			const { keys, chatId, log } = await fixture();
			const messages = Array.from(
				{ length: 200 },
				(_, index): AgentChatMessage => ({
					messageId: 'seed-' + index,
					at: at + index,
					content: { kind: 'agent', text: 'Fixture message ' + index }
				})
			);
			const mock = await agentChatMock({
				production: false,
				keys,
				log,
				fixtures: [{ chatId, messages, reply: 'immediate' }]
			});
			const newest = await mock.read(chatId);
			expect(newest.messages.map(({ sequence }) => sequence)).toEqual(
				Array.from({ length: 30 }, (_, index) => 200 - index)
			);
			expect(newest.more).toBe(true);
			expect((await mock.read(chatId, { before: 171 })).messages[0]?.sequence).toBe(170);
			const outbound = await sealedAgentChat(keys, chatId, sender);
			expect(await mock.append(outbound)).toEqual({ sequence: 201 });
			expect(await mock.append(await sealedAgentChat(keys, chatId, sender))).toEqual({
				sequence: 201
			});
			const delta = await mock.read(chatId, { after: 200 });
			expect(delta.messages.map(({ sequence }) => sequence)).toEqual([201, 202]);
			expect(delta.more).toBe(false);
			expect((await openSealedAgentChat(keys, chatId, delta.messages[1]!)).content).toEqual({
				kind: 'agent',
				text: 'Simulated reply'
			});
			expect(network).not.toHaveBeenCalled();
			expect(log).toHaveBeenCalledWith(expect.stringContaining('MOCK'));
		}
	));

test('mock chat is refused in production before fixtures or logging start', async () => {
	const { keys, log } = await fixture();
	await expect(agentChatMock({ production: true, keys, log, fixtures: [] })).rejects.toThrow(
		'disabled in production'
	);
	expect(log).not.toHaveBeenCalled();
});

test('offline mock stores the outgoing message and emits no simulated reply', async () => {
	const { keys, chatId, log } = await fixture();
	const mock = await agentChatMock({
		production: false,
		keys,
		log,
		fixtures: [{ chatId, messages: [], reply: 'offline' }]
	});
	const record = await sealedAgentChat(keys, chatId, sender);
	expect(await mock.append(record)).toEqual({ sequence: 1 });
	expect(await mock.read(chatId)).toEqual({ messages: [{ ...record, sequence: 1 }], more: false });
});
