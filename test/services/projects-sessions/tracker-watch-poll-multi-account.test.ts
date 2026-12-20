import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import { MockInboundWatchAdapter } from '../../../src/adapters/projects-sessions/MockInboundWatchAdapter';
import type {
	InboundWatchAdapter,
	InboundWatchEvent
} from '../../../src/adapters/projects-sessions/MockInboundWatchAdapter.types';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerWatchRepository } from '../../../src/repositories/projects-sessions/TrackerWatchRepository';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerWatchPollService } from '../../../src/services/projects-sessions/TrackerWatchPollService';
import { TrackerWatchService } from '../../../src/services/projects-sessions/TrackerWatchService';

function createFixture() {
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
		fields: { title: 'Wait on replies', status: 'blocked', blocked_reason: 'waiting' }
	});
	const lease = { owner: 'daniel-primary-mbp', tryAcquire: () => () => {} };
	return { repo, watches, lease, now, advance };
}

function mockMailbox(
	account: string,
	label: string,
	event: Omit<InboundWatchEvent, 'channel' | 'account' | 'accountLabel'>
): InboundWatchAdapter {
	const fixture: InboundWatchEvent = { ...event, channel: 'gmail', account, accountLabel: label };
	return {
		channel: 'gmail',
		account,
		label,
		poll: vi
			.fn<InboundWatchAdapter['poll']>()
			.mockImplementation((list) => new MockInboundWatchAdapter('gmail', [fixture]).poll(list))
	};
}

function buildThreeMailboxes(now: () => number) {
	const personal = mockMailbox('daniel@example.com', 'personal', {
		externalEventId: 'p-1',
		sender: 'support@vendor.com',
		subject: 'Status update',
		body: 'Personal mailbox reply',
		receivedAt: now()
	});
	const greymass = mockMailbox('daniel@greymass.com', 'greymass', {
		externalEventId: 'g-1',
		sender: 'ops@greymass.com',
		subject: 'Status check',
		body: 'Greymass mailbox reply',
		receivedAt: now()
	});
	const admin: InboundWatchAdapter = {
		channel: 'gmail',
		account: 'admin@example.com',
		label: 'admin',
		poll: vi.fn<InboundWatchAdapter['poll']>().mockResolvedValue({
			events: [],
			cursors: {},
			retryAfterMs: 30_000,
			error: { retryable: true, message: 'Gmail API returned HTTP 429' }
		})
	};
	return { personal, greymass, admin };
}

it('TrackerWatchPollService polls several Gmail mailboxes at once with per-account backoff and error attribution', async () => {
	const { repo, watches, lease, now, advance } = createFixture();
	const alerts: Array<{ summary: string }> = [];
	watches.add({
		itemId: 'xbzn1r0000',
		channel: 'gmail',
		account: '',
		criteria: { subject: 'Status' },
		oneShot: false
	});
	watches.add({
		itemId: 'xbzn1r0000',
		channel: 'gmail',
		account: 'greymass',
		criteria: { sender: 'ops@greymass.com' },
		oneShot: false
	});

	const { personal, greymass, admin } = buildThreeMailboxes(now);
	const poller = new TrackerWatchPollService(repo, watches, {
		lease,
		adapters: [admin, personal, greymass],
		now,
		notify: (alert) => {
			alerts.push(alert);
		}
	});

	const run1 = await poller.pollOnce();
	expect(run1.delivered).toBe(3);
	expect(run1.errors[0]).toMatchObject({ account: 'admin@example.com', label: 'admin' });
	expect(alerts.some((a) => a.summary.includes('daniel@example.com'))).toBe(true);
	expect(alerts.some((a) => a.summary.includes('daniel@greymass.com'))).toBe(true);

	advance(10_000);
	const run2 = await poller.pollOnce();
	expect(admin.poll).toHaveBeenCalledTimes(1);
	expect(personal.poll).toHaveBeenCalledTimes(2);
	expect(greymass.poll).toHaveBeenCalledTimes(2);
	expect(run2.duplicates).toBe(3);

	advance(25_000);
	await poller.pollOnce();
	expect(admin.poll).toHaveBeenCalledTimes(2);
});
