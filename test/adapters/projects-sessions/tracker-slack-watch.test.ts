import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, it, vi } from 'vitest';
import { TrackerSlackWatchAdapter } from '../../../src/adapters/projects-sessions/TrackerSlackWatchAdapter';
import type { PlatformEventHandler } from '../../../src/core/agents-providers/platformAdapter.types';
import type { QaSlackMessage } from '../../../src/core/agents-providers/qaSync.types';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerWatchRepository } from '../../../src/repositories/projects-sessions/TrackerWatchRepository';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerWatchPollService } from '../../../src/services/projects-sessions/TrackerWatchPollService';
import { TrackerWatchService } from '../../../src/services/projects-sessions/TrackerWatchService';

const criteria = { channelId: 'C1', threadTs: '1700000000.000000' };
const account = 'T1';
const first = '1700000001.000001';
const second = '1700000001.000002';
const third = '1700000001.000003';
const text = 'Approved. Login code 123456 https://example.invalid/?sig=private';
const watch = {
	id: 'w1',
	itemId: 'slack00001',
	channel: 'slack',
	account,
	criteria,
	state: 'active',
	cursor: null,
	createdAt: 0,
	updatedAt: 0,
	triggeredAt: null,
	oneShot: false,
	unblockOnReply: true
} as const;

afterEach(() => vi.unstubAllGlobals());

function mockSlack(rows: QaSlackMessage[] = [], workspaceId = account) {
	const network = vi.fn(() => {
		throw new Error('MOCK only');
	});
	vi.stubGlobal('fetch', network);
	const replies = vi.fn(async (_channel: string, _parent: string) => rows);
	const wake = vi.fn();
	const controller = new AbortController();
	let receive: PlatformEventHandler;
	let ready: () => Promise<void>;
	const adapter = new TrackerSlackWatchAdapter({
		workspaceId: account,
		channels: ['C1', 'C2'],
		selfUserIds: ['U1'],
		wake,
		history: { replies, identity: async () => ({ workspaceUrl: 'https://mock.slack.com/' }) },
		platform(connected) {
			ready = connected;
			return {
				identity: async () => ({ workspaceId, botId: 'B1', botUserId: 'U2' }),
				subscribe: async (handler, signal) => {
					receive = handler;
					await connected();
					await new Promise<void>((resolve) =>
						signal.addEventListener('abort', () => resolve(), { once: true })
					);
				}
			};
		}
	});
	const push = (
		messageId: string,
		senderId = 'U3',
		threadId = criteria.threadTs,
		channelId = 'C1'
	) =>
		receive(
			{ id: 'ev' + messageId, channelId, threadId, messageId, senderId, text },
			controller.signal
		);
	return { adapter, replies, push, wake, reconnect: () => ready(), network, controller };
}

async function startMock(rows?: QaSlackMessage[]) {
	const mock = mockSlack(rows);
	const listening = mock.adapter.subscribe(mock.controller.signal);
	await vi.waitFor(() => expect(mock.wake).toHaveBeenCalledOnce());
	return {
		...mock,
		stop: async () => {
			mock.controller.abort();
			await listening;
			expect(mock.network).not.toHaveBeenCalled();
		}
	};
}

it('MOCK merges startup and reconnect history with socket replies and honors persisted ts', async () => {
	const rows = [
		{ ts: criteria.threadTs, user: 'U3', text },
		{ ts: first, user: 'U3', text }
	];
	const m = await startMock(rows);
	await m.push(first);
	const result = await m.adapter.poll([watch]);
	expect(m.replies).toHaveBeenCalledWith('C1', criteria.threadTs);
	expect(result.cursors).toEqual({ w1: first });
	expect(result.events.map((x) => x.event.externalEventId)).toEqual(['C1:' + first]);
	expect(JSON.stringify(result)).not.toMatch(/123456|private/);
	expect(result.events[0].event.body).toContain('[REDACTED]');
	const resumed = { ...watch, cursor: first };
	await m.push(first);
	await m.push(second, 'U1');
	await m.push(second, 'U2');
	await m.push(second, 'U3', first);
	await m.push(second, 'U3', criteria.threadTs, 'C2');
	expect((await m.adapter.poll([resumed])).events).toEqual([]);
	expect(m.replies).toHaveBeenCalledOnce();
	rows.push({ ts: second, user: 'U3', text });
	await m.reconnect();
	await m.push(third);
	m.replies.mockRejectedValueOnce(new Error(text));
	const failed = await m.adapter.poll([resumed]);
	expect(failed).toMatchObject({ events: [], cursors: {}, error: { retryable: true } });
	expect(JSON.stringify(failed)).not.toContain('123456');
	const recovered = await m.adapter.poll([resumed]);
	expect(recovered.events.map((x) => x.event.externalEventId)).toEqual([
		'C1:' + second,
		'C1:' + third
	]);
	expect(recovered.cursors.w1).toBe(third);
	await m.stop();
});

it('MOCK scopes history, ignores bots, self and non-replies, and isolates matching channels', async () => {
	const m = await startMock([
		{ ts: first, user: 'U1', text },
		{ ts: second, user: 'U3', botId: 'B3', text },
		{ ts: second, user: 'U3', subtype: 'bot_message', text },
		{ ts: third, user: 'U3', text }
	]);
	await m.adapter.poll([
		{ ...watch, account: 'T2' },
		{ ...watch, state: 'paused' },
		{ ...watch, criteria: {} },
		{ ...watch, criteria: { ...criteria, channelId: 'C3' } }
	]);
	expect(m.replies).not.toHaveBeenCalled();
	const result = await m.adapter.poll([
		watch,
		{ ...watch, id: 'w2', criteria: { ...criteria, channelId: 'C2' } }
	]);
	expect(result.events.map((x) => x.event.externalEventId)).toEqual(['C1:' + third, 'C2:' + third]);
	await m.stop();
});

it('MOCK wakes the leased poll service for live replies with a single redacted unblock and notification', async () => {
	const m = await startMock();
	const db = new DatabaseSync(':memory:');
	try {
		const store = new TrackerPersistenceService(db, 'mock-host');
		const items = new TrackerItemReadRepository(db, Date.now);
		const repo = new TrackerWatchRepository(db);
		repo.initialize();
		const watches = new TrackerWatchService(store, items, repo);
		const itemId = watch.itemId;
		store.appendLocal({
			itemId,
			fields: { title: 'Slack reply', status: 'blocked', blocked_reason: 'Waiting' }
		});
		const active = watches.add({ itemId, channel: 'slack', account, criteria, oneShot: false });
		const notify = vi.fn();
		const service = new TrackerWatchPollService(repo, watches, {
			lease: { owner: 'mock', tryAcquire: () => () => {} },
			adapters: [m.adapter],
			notify
		});
		await service.pollOnce();
		m.wake.mockImplementation(() => service.pollOnce());
		await m.push(first);
		await m.push(first);
		expect(m.replies).toHaveBeenCalledOnce();
		expect(notify).toHaveBeenCalledOnce();
		expect(notify.mock.calls[0][0].unblocked).toBe(true);
		expect(items.get(itemId).status).toBe('open');
		expect(repo.find(active.id)?.cursor).toBe(first);
		expect(repo.events(active.id)).toHaveLength(1);
		expect(
			JSON.stringify([repo.events(active.id), notify.mock.calls, items.get(itemId)])
		).not.toMatch(/123456|private/);
	} finally {
		db.close();
		await m.stop();
	}
});

it('MOCK merges a socket reply arriving while history is outstanding before advancing the cursor', async () => {
	const m = await startMock();
	m.replies.mockImplementationOnce(async () => {
		await m.push(second);
		return [{ ts: third, user: 'U3', text }];
	});
	const result = await m.adapter.poll([{ ...watch, cursor: first }]);
	expect(result.events.map((match) => match.event.externalEventId)).toEqual([
		'C1:' + second,
		'C1:' + third
	]);
	expect(result.cursors.w1).toEqual(third);
	await m.stop();
	expect((await m.adapter.poll([watch])).events).toEqual([]);
});

it('MOCK refuses a different workspace before reading history or subscribing', async () => {
	const m = mockSlack([], 'T2');
	await expect(m.adapter.subscribe(m.controller.signal)).rejects.toThrow('identity-mismatch');
	expect(m.wake).not.toHaveBeenCalled();
	expect(m.replies).not.toHaveBeenCalled();
	expect(m.network).not.toHaveBeenCalled();
});
