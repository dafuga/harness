import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import { TrackerTelegramWatchAdapter } from '../../../src/adapters/projects-sessions/TrackerTelegramWatchAdapter';
import type {
	TelegramWatchMessage,
	TrackerTelegramWatchAdapterConfig
} from '../../../src/adapters/projects-sessions/TrackerTelegramWatchAdapter.types';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerWatchRepository } from '../../../src/repositories/projects-sessions/TrackerWatchRepository';
import type { TrackerWatch } from '../../../src/repositories/projects-sessions/TrackerWatchRepository.types';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerWatchPollService } from '../../../src/services/projects-sessions/TrackerWatchPollService';
import { TrackerWatchService } from '../../../src/services/projects-sessions/TrackerWatchService';

const account = 'synthetic';
const chatId = '-101';
const createdAt = Date.UTC(2026, 10, 30);
const watch: TrackerWatch = {
	id: 'watch1',
	itemId: 'mock000001',
	channel: 'telegram',
	account,
	criteria: { chatId },
	state: 'active',
	createdAt,
	updatedAt: createdAt,
	triggeredAt: null,
	oneShot: false,
	unblockOnReply: true,
	cursor: null
};
const reply: TelegramWatchMessage = {
	chatId,
	senderId: '21',
	messageId: 9,
	replyToMessageId: 3,
	receivedAt: createdAt + 1000,
	text: 'Ready. Verification code: 123456. ' + 'detail '.repeat(100)
};

function mockHistory(messages: TelegramWatchMessage[]) {
	const readHistory = vi
		.fn<TrackerTelegramWatchAdapterConfig['readHistory']>()
		.mockResolvedValue(messages);
	const adapter = new TrackerTelegramWatchAdapter({ account, selfId: '11', readHistory });
	return { adapter, readHistory };
}

it('MOCK scopes replies by account, chat, exact sender and parent before returning safe summaries', async () => {
	const { adapter, readHistory } = mockHistory([
		{ ...reply, chatId: '-102', messageId: 500 },
		{ ...reply, messageId: 8, receivedAt: createdAt - 1 },
		{ ...reply, messageId: 10, senderId: '11' },
		{ ...reply, messageId: 11, outgoing: true },
		{ ...reply, messageId: 12, senderId: '210' },
		{ ...reply, messageId: 13, replyToMessageId: 4 },
		reply,
		reply
	]);
	const { signal } = new AbortController();
	const result = await adapter.poll(
		[
			{ ...watch, criteria: { chatId, sender: '21', threadId: '3' } },
			{ ...watch, id: 'other', account: 'secondary' },
			{ ...watch, id: 'paused', state: 'paused' },
			{ ...watch, id: 'missing', criteria: {} }
		],
		signal
	);
	expect(readHistory).toHaveBeenCalledExactlyOnceWith(
		{ account, chatId, afterMessageId: 0, sinceMs: createdAt },
		signal
	);
	expect(result.cursors).toEqual({ watch1: '13' });
	expect(result.events).toHaveLength(1);
	const [{ event, redacted }] = result.events;
	expect(event).toMatchObject({
		externalEventId: 'telegram:-101:9',
		threadId: '3',
		sender: '21',
		body: redacted.snippet
	});
	expect(redacted.summary).toContain('Ready');
	expect(redacted.summary.length).toBeLessThanOrEqual(500);
	expect(JSON.stringify(result)).not.toContain('123456');
});

it('MOCK isolates per-watch watermarks and delivers oldest first without self or replay', async () => {
	const { adapter, readHistory } = mockHistory([
		{ ...reply, messageId: 12, senderId: '11' },
		{ ...reply, messageId: 10 },
		reply,
		reply
	]);
	const result = await adapter.poll([
		{ ...watch, cursor: '8' },
		{ ...watch, id: 'later', cursor: '9' }
	]);
	expect(readHistory).toHaveBeenCalledTimes(1);
	expect(result.events.map(({ watchId, event }) => [watchId, event.externalEventId])).toEqual([
		['watch1', 'telegram:-101:9'],
		['watch1', 'telegram:-101:10'],
		['later', 'telegram:-101:10']
	]);
	expect(result.cursors).toEqual({ watch1: '12', later: '12' });
});

it('MOCK never reads without an active binding or after cancellation', async () => {
	const { adapter, readHistory } = mockHistory([]);
	expect(
		await adapter.poll([
			{ ...watch, account: '' },
			{ ...watch, channel: 'gmail' }
		])
	).toEqual({ events: [], cursors: {} });
	const invalid = await adapter.poll([{ ...watch, cursor: 'corrupt' }]);
	expect(invalid.error?.retryable).toBe(false);
	await expect(adapter.poll([watch], AbortSignal.abort())).rejects.toMatchObject({
		name: 'AbortError'
	});
	expect(readHistory).not.toHaveBeenCalled();
});

function mockHub(db: DatabaseSync) {
	let clock = createdAt;
	const now = () => clock;
	const store = new TrackerPersistenceService(db, 'mock-hub', { now });
	const items = new TrackerItemReadRepository(db, now);
	const repo = new TrackerWatchRepository(db);
	repo.initialize();
	store.appendLocal({
		itemId: watch.itemId,
		fields: { title: 'Mock reply', status: 'blocked', blocked_reason: 'reply' }
	});
	const watches = new TrackerWatchService(store, items, repo, { now });
	const added = watches.add({
		itemId: watch.itemId,
		channel: 'telegram',
		account,
		criteria: { chatId },
		oneShot: false
	});
	const notify = vi.fn();
	const release = vi.fn();
	const lease = { owner: 'mock-hub', tryAcquire: vi.fn(() => release) };
	const poller = (adapter: TrackerTelegramWatchAdapter) =>
		new TrackerWatchPollService(repo, watches, { lease, adapters: [adapter], now, notify });
	return {
		added,
		repo,
		items,
		notify,
		release,
		poller,
		advance: () => {
			clock += 15_000;
		}
	};
}

it('MOCK backs off under the lease, persists redacted delivery, unblocks once and resumes from SQLite', async () => {
	const db = new DatabaseSync(':memory:');
	try {
		const hub = mockHub(db);
		const { adapter, readHistory } = mockHistory([reply]);
		readHistory.mockRejectedValueOnce(new Error('private transport details'));
		const poller = hub.poller(adapter);
		const failed = await poller.pollOnce();
		expect(failed.errors).toMatchObject([
			{ channel: 'telegram', retryable: true, nextAllowedAt: createdAt + 15_000 }
		]);
		expect(JSON.stringify(failed)).not.toContain('private');
		expect(hub.repo.find(hub.added.id)?.cursor).toBeNull();
		await poller.pollOnce();
		expect(readHistory).toHaveBeenCalledTimes(1);
		hub.advance();
		expect((await poller.pollOnce()).delivered).toBe(1);
		expect(hub.repo.find(hub.added.id)?.cursor).toBe('9');
		expect(hub.items.get(watch.itemId).status).toBe('open');
		const restart = mockHistory([reply, { ...reply, messageId: 10 }]);
		expect((await hub.poller(restart.adapter).pollOnce()).delivered).toBe(1);
		expect(restart.readHistory).toHaveBeenCalledWith(
			expect.objectContaining({ afterMessageId: 9 }),
			undefined
		);
		expect(hub.notify).toHaveBeenCalledTimes(2);
		expect(hub.release).toHaveBeenCalledTimes(4);
		const receipts = hub.repo.events(hub.added.id);
		expect(receipts).toHaveLength(2);
		expect(JSON.stringify([receipts, hub.notify.mock.calls])).not.toContain('123456');
	} finally {
		db.close();
	}
});

it('MOCK discards partial history and retries both chats without network access', async () => {
	const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected fetch'));
	try {
		const { adapter, readHistory } = mockHistory([]);
		const second = { ...reply, chatId: '-102' };
		const watches = [watch, { ...watch, id: 'other', criteria: { chatId: second.chatId } }];
		readHistory.mockResolvedValueOnce([reply]).mockRejectedValueOnce(new Error('partial'));
		expect(await adapter.poll(watches)).toMatchObject({
			events: [],
			cursors: {},
			error: { retryable: true }
		});
		readHistory.mockResolvedValueOnce([reply]).mockResolvedValueOnce([second]);
		const retried = await adapter.poll(watches);
		expect(retried.events.map((m) => m.event.externalEventId)).toEqual([
			'telegram:-101:9',
			'telegram:-102:9'
		]);
		expect(retried.cursors).toEqual({ watch1: '9', other: '9' });
		expect(network).not.toHaveBeenCalled();
	} finally {
		network.mockRestore();
	}
});
