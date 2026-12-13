import { measureWorkload } from '../../../../../test/support/measureWorkload';
import { expect, test, vi } from 'vitest';
import { AgentChatReaderService } from '../../../src/services/networking-security/AgentChatReaderService';
import { agentChatMock } from '../../../src/utils/networking-security/agentChatMock';
import { sealedAgentChatId } from '../../../src/utils/networking-security/sealedAgentChat';
import type { SealedAgentChatRow } from '../../../src/utils/networking-security/sealedAgentChat.types';
import {
	newScopeKeys,
	sealedScopeKeys
} from '../../../src/utils/networking-security/sealedScopeKeys';

const visible = 'Synthetic case: Café wall framing';

async function fixture() {
	const keys = await sealedScopeKeys(newScopeKeys());
	const chatId = await sealedAgentChatId(keys, 'fixture-conversation');
	const source = await agentChatMock({
		keys,
		production: false,
		log: () => {},
		fixtures: [
			{
				chatId,
				reply: 'offline',
				messages: [
					{ messageId: 'message-1', at: 123, content: { kind: 'agent', text: visible } },
					{ messageId: 'message-2', at: 124, content: { kind: 'agent', text: 'Roof complete' } }
				]
			}
		]
	});
	let stored: SealedAgentChatRow[] = [];
	const cache = {
		read: async () => stored,
		merge: vi.fn(async (_chatId: string, rows: SealedAgentChatRow[], limit: number) => {
			expect(limit).toBe(200);
			stored = rows.slice(0, limit);
		})
	};
	const lock = new AbortController();
	const keysForEpoch = async (epoch: number) => (epoch === keys.epoch ? keys : undefined);
	const options = { source, cache, signal: lock.signal, keysForEpoch };
	return { chatId, cache, options, lock, reader: new AgentChatReaderService(options) };
}

test('the reader caches wire rows, opens them offline, and searches locally in text and titles', () =>
	measureWorkload(
		'remote.service.networking-security-agent-chat-reader',
		'offline-read-and-search',
		async () => {
			const { reader, chatId, cache, options } = await fixture();
			const page = await reader.fetchPage(chatId);
			expect(page.rows.map((row) => row.sequence)).toEqual([2, 1]);
			expect(JSON.stringify(await cache.read())).not.toContain(visible);
			const read = vi.fn(async () => {
				throw new Error('Offline');
			});
			const offline = new AgentChatReaderService({
				...options,
				source: { ...options.source, read }
			});
			const rows = await offline.readCached(chatId);
			expect(rows).toEqual(page.rows);
			const threads = [{ chatId, title: 'Birch', rows }];
			expect(offline.search(threads, 'cafe\u0301').map(({ row }) => row.messageId)).toEqual([
				'message-1'
			]);
			expect(offline.search(threads, 'birch').map(({ row }) => row.messageId)).toEqual([
				'message-2',
				'message-1'
			]);
			expect(read).not.toHaveBeenCalled();
		}
	));

test('the reader refuses missing keys, a record from another chat, and requests after locking', async () => {
	const { reader, chatId, cache, lock, options } = await fixture();
	const locked = new AgentChatReaderService({ ...options, keysForEpoch: async () => undefined });
	await expect(locked.fetchPage(chatId)).rejects.toThrow('Chat keys are unavailable');
	const misrouted = new AgentChatReaderService({
		...options,
		source: { ...options.source, read: () => options.source.read(chatId) }
	});
	await expect(misrouted.fetchPage('A'.repeat(43))).rejects.toThrow('Chat message routing');
	lock.abort();
	await expect(reader.fetchPage(chatId)).rejects.toThrow();
	expect(() => reader.search([], visible)).toThrow();
	expect(cache.merge).not.toHaveBeenCalled();
});
