import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import { TrackerGmailWatchAdapter } from '../../../src/adapters/projects-sessions/TrackerGmailWatchAdapter';
import { MockInboundWatchAdapter } from '../../../src/adapters/projects-sessions/MockInboundWatchAdapter';
import type { InboundWatchAdapter } from '../../../src/adapters/projects-sessions/MockInboundWatchAdapter.types';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerWatchRepository } from '../../../src/repositories/projects-sessions/TrackerWatchRepository';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerWatchPollService } from '../../../src/services/projects-sessions/TrackerWatchPollService';
import { TrackerWatchService } from '../../../src/services/projects-sessions/TrackerWatchService';

function createPollFixture(hostEffectsHeld = false) {
	let clock = Date.UTC(2026, 11, 6, 12, 0, 0);
	const now = () => clock;
	const advance = (ms: number) => {
		clock += ms;
	};
	const db = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(db, 'daniel-primary-mbp', { now });
	const items = new TrackerItemReadRepository(db, now);
	const repo = new TrackerWatchRepository(db);
	repo.initialize();
	const watches = new TrackerWatchService(store, items, repo, { now });
	store.appendLocal({
		itemId: 'xbzn1r0000',
		fields: {
			title: 'Wait on Anthropic support reply',
			status: 'blocked',
			blocked_reason: 'waiting on Anthropic support reply'
		}
	});
	const alerts: Array<{ itemId: string; watchId: string; summary: string; unblocked: boolean }> =
		[];
	const lease = { owner: 'daniel-primary-mbp', tryAcquire: () => () => {} };
	return { db, store, items, repo, watches, alerts, lease, now, advance, hostEffectsHeld };
}

function rateLimitedGmail() {
	return {
		channel: 'gmail',
		poll: vi.fn<InboundWatchAdapter['poll']>().mockResolvedValue({
			events: [],
			cursors: {},
			retryAfterMs: 30_000,
			error: { retryable: true, message: '429 rate limited' }
		})
	} satisfies InboundWatchAdapter;
}

it('TrackerWatchPollService delivers fake reply end-to-end: redacted note, unblock, CoS alert, and idempotent dedup', async () => {
	await mockGmailRoute();
	const { items, repo, watches, alerts, lease, now } = createPollFixture();
	const watch = watches.add({
		itemId: 'xbzn1r0000',
		channel: 'gmail',
		account: 'daniel@example.com',
		criteria: { threadId: '1a248b8112a2e0c4' }
	});
	const adapter = new MockInboundWatchAdapter('gmail', [
		{
			externalEventId: 'gmail-msg-1',
			channel: 'gmail',
			account: 'daniel@example.com',
			threadId: '1a248b8112a2e0c4',
			sender: 'support@anthropic.com',
			subject: 'Re: CVP Defense Access',
			body: 'Approved! Your temporary code is 884422.',
			receivedAt: now()
		}
	]);
	const poller = new TrackerWatchPollService(repo, watches, {
		lease,
		adapters: [adapter],
		now,
		notify: (alert) => {
			alerts.push(alert);
		}
	});

	const first = await poller.pollOnce();
	expect(first.leased).toBe(true);
	expect(first.delivered).toBe(1);
	expect(first.duplicates).toBe(0);
	expect(alerts).toHaveLength(1);
	expect(alerts[0]?.itemId).toBe('xbzn1r0000');
	expect(alerts[0]?.unblocked).toBe(true);
	expect(alerts[0]?.summary).not.toContain('884422');
	expect(items.get('xbzn1r0000').status).toBe('open');
	expect(repo.find(watch.id)?.state).toBe('triggered');

	const second = await poller.pollOnce();
	expect(second.delivered).toBe(0);
	expect(alerts).toHaveLength(1);
});

it('TrackerWatchPollService respects hostEffectsHeld, exclusive lease contention, and per-channel backoff without blocking other channels', async () => {
	const { repo, watches, alerts, lease, now, advance } = createPollFixture();
	watches.add({
		itemId: 'xbzn1r0000',
		channel: 'gmail',
		criteria: { threadId: 't-1' },
		oneShot: false
	});
	watches.add({
		itemId: 'xbzn1r0000',
		channel: 'messenger',
		criteria: { sender: 'Sam' },
		oneShot: false
	});

	const failingGmail = rateLimitedGmail();
	const messenger = new MockInboundWatchAdapter('messenger', [
		{
			externalEventId: 'm-1',
			channel: 'messenger',
			sender: 'Sam',
			body: 'Hey Daniel, confirmed!',
			receivedAt: now()
		}
	]);

	const heldPoller = new TrackerWatchPollService(repo, watches, {
		lease,
		adapters: [failingGmail, messenger],
		hostEffectsHeld: true,
		now
	});
	expect((await heldPoller.pollOnce()).skipped).toBe('held');
	expect(failingGmail.poll).toHaveBeenCalledTimes(0);

	const poller = new TrackerWatchPollService(repo, watches, {
		lease,
		adapters: [failingGmail, messenger],
		now,
		notify: (alert) => {
			alerts.push(alert);
		}
	});
	const run1 = await poller.pollOnce();
	expect(run1.delivered).toBe(1);
	expect(run1.errors).toHaveLength(1);
	expect(failingGmail.poll).toHaveBeenCalledTimes(1);

	// Within 30s backoff window: gmail skipped, messenger still runs (deduped)
	advance(10_000);
	const run2 = await poller.pollOnce();
	expect(failingGmail.poll).toHaveBeenCalledTimes(1);
	expect(run2.duplicates).toBe(1);

	// After backoff expires: gmail retries
	advance(25_000);
	await poller.pollOnce();
	expect(failingGmail.poll).toHaveBeenCalledTimes(2);
});

// Step 1 only. The metadata transport, launch and outage notification are test doubles.
async function mockGmailRoute() {
	const { db, items, repo, watches, lease, now, advance } = createPollFixture();
	const account = 'owner@example.test';
	const threadId = 'abcdef0123456789';
	const itemId = 'xbzn1r0000';
	const criteria = { threadId };
	const watch = watches.add({ itemId, channel: 'gmail', account, criteria, oneShot: false });
	const startSession = vi.fn();
	const alert = vi.fn();
	const fetcher = mockThread(threadId, now);
	const adapter = new TrackerGmailWatchAdapter({
		account,
		readAccessToken: async () => 'MOCK',
		fetcher: Object.assign(fetcher, { preconnect: vi.fn() })
	});
	const poller = new TrackerWatchPollService(repo, watches, {
		lease,
		adapters: [adapter],
		now,
		notify: ({ itemId }) => startSession(itemId)
	});
	let outage = false;
	async function tick() {
		const run = await poller.pollOnce();
		if (run.errors.length && !outage) alert('Gmail unavailable');
		if (run.errors.length || run.delivered || run.duplicates) outage = !!run.errors.length;
		return run;
	}
	expect((await tick()).delivered).toBe(0);
	expect((await tick()).errors[0]?.retryable).toBe(true);
	await tick();
	expect(fetcher).toHaveBeenCalledTimes(2);
	advance(15000);
	expect((await tick()).errors).toHaveLength(1);
	expect(startSession).not.toHaveBeenCalled();
	advance(30000);
	expect((await tick()).delivered).toBe(1);
	expect(items.get(itemId).status).toBe('open');
	expect((await tick()).duplicates).toBe(1);
	watches.remove(watch.id);
	await tick();
	expect(fetcher).toHaveBeenCalledTimes(5);
	for (const [url] of fetcher.mock.calls)
		expect(new URL(String(url)).pathname).toBe(
			'/gmail/v1/users/owner%40example.test/threads/' + threadId
		);
	expect(startSession).toHaveBeenCalledExactlyOnceWith(itemId);
	expect(alert).toHaveBeenCalledExactlyOnceWith('Gmail unavailable');
	db.close();
}

function mockThread(threadId: string, now: () => number) {
	const sent = { id: 'a1', threadId, labelIds: ['SENT'], internalDate: String(now()) };
	const headers = [{ name: 'From', value: 'peer@example.test' }];
	const reply = { ...sent, id: 'a2', labelIds: ['INBOX'], payload: { headers } };
	return vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json({ messages: [sent] }))
		.mockResolvedValueOnce(new Response(null, { status: 503 }))
		.mockResolvedValueOnce(new Response(null, { status: 503 }))
		.mockImplementation(async () => Response.json({ messages: [sent, reply] }));
}
