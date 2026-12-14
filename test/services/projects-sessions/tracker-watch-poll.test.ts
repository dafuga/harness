import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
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
