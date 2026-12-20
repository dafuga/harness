import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { MockInboundWatchAdapter } from '../../../src/adapters/projects-sessions/MockInboundWatchAdapter';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerWatchRepository } from '../../../src/repositories/projects-sessions/TrackerWatchRepository';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerWatchService } from '../../../src/services/projects-sessions/TrackerWatchService';

function createFixture() {
	const db = new DatabaseSync(':memory:');
	const now = () => Date.UTC(2026, 11, 6, 12, 0, 0);
	const store = new TrackerPersistenceService(db, 'daniel-primary-mbp', { now });
	const items = new TrackerItemReadRepository(db);
	const watches = new TrackerWatchRepository(db);
	watches.initialize();
	const service = new TrackerWatchService(store, items, watches, { now });
	store.appendLocal({
		itemId: 'xbzn1r0000',
		fields: {
			title: 'Wait on Anthropic CVP reply',
			status: 'blocked',
			blocked_reason: 'waiting on Anthropic support reply'
		}
	});
	return { db, store, items, watches, service };
}

it('TrackerWatchRepository, MockInboundWatchAdapter, and TrackerWatchService creates, lists, and cancels watches and deduplicates inbound events idempotently', () => {
	const { items, watches, service } = createFixture();
	const watch = service.add({
		itemId: 'xbzn1r0000',
		channel: 'gmail',
		account: 'daniel@example.com',
		criteria: { threadId: '1a248b8112a2e0c4' }
	});
	expect(watch.state).toBe('active');
	expect(watch.unblockOnReply).toBe(true);
	expect(watch.oneShot).toBe(true);
	expect(service.list({ itemId: 'xbzn1r0000' })).toHaveLength(1);

	const nonMatch = service.applyEvent(watch.id, {
		externalEventId: 'msg-other',
		channel: 'gmail',
		account: 'daniel@example.com',
		threadId: 'different-thread',
		sender: 'support@anthropic.com',
		body: 'Wrong thread',
		receivedAt: Date.UTC(2026, 11, 6, 12, 5, 0)
	});
	expect(nonMatch.matched).toBe(false);

	const reply = {
		externalEventId: 'msg-1',
		channel: 'gmail' as const,
		account: 'daniel@example.com',
		threadId: '1a248b8112a2e0c4',
		sender: 'support@anthropic.com',
		subject: 'Re: CVP Defense Access',
		body: 'Approved! Your verification code is 123456 and token sk-ant-secretvalue1234567890.',
		receivedAt: Date.UTC(2026, 11, 6, 12, 10, 0)
	};
	const first = service.applyEvent(watch.id, reply);
	expect(first.matched).toBe(true);
	expect(first.duplicate).toBe(false);
	expect(first.unblocked).toBe(true);
	expect(first.watch?.state).toBe('triggered');
	expect(first.summary).not.toContain('123456');
	expect(first.summary).not.toContain('sk-ant-');

	const updated = items.get('xbzn1r0000');
	expect(updated.status).toBe('open');
	const noteCount = updated.notes_log.length;
	expect(noteCount).toBe(1);
	expect(updated.notes_log[0]?.text).not.toContain('123456');
	expect(updated.notes_log[0]?.text).not.toContain('sk-ant-');

	const duplicate = service.applyEvent(watch.id, reply);
	expect(duplicate.matched).toBe(true);
	expect(duplicate.duplicate).toBe(true);
	expect(items.get('xbzn1r0000').notes_log.length).toBe(noteCount);
	expect(watches.events(watch.id)).toHaveLength(1);

	expect(() => service.remove('w_missing')).toThrow('watch not found');
	expect(() => service.applyEvent('w_missing', reply)).toThrow('watch not found');
	const removed = service.remove(watch.id);
	expect(removed.state).toBe('cancelled');
});

it('TrackerWatchRepository, MockInboundWatchAdapter, and TrackerWatchService polls deterministically in MockInboundWatchAdapter with zero live calls', async () => {
	const { service } = createFixture();
	const watch = service.add({
		itemId: 'xbzn1r0000',
		channel: 'messenger',
		criteria: { sender: 'Alex' },
		oneShot: false
	});
	const adapter = new MockInboundWatchAdapter('messenger', [
		{
			externalEventId: 'm-out',
			channel: 'messenger',
			sender: 'Alex',
			body: 'Self message should be ignored',
			receivedAt: Date.UTC(2026, 11, 6, 12, 1, 0),
			outbound: true
		},
		{
			externalEventId: 'm-in',
			channel: 'messenger',
			sender: 'Alex',
			body: 'See you at 5pm! OTP: 778899',
			receivedAt: Date.UTC(2026, 11, 6, 12, 2, 0)
		}
	]);
	const polled = await adapter.poll([watch]);
	expect(polled.events).toHaveLength(1);
	expect(polled.events[0]?.watchId).toBe(watch.id);
	expect(polled.events[0]?.event.externalEventId).toBe('m-in');
	expect(polled.events[0]?.redacted.summary).not.toContain('778899');
});

it('TrackerWatchService lists configured accounts and matches multi-account label selectors', () => {
	const { store, items, watches } = createFixture();
	const now = () => Date.UTC(2026, 11, 6, 12, 0, 0);
	const service = new TrackerWatchService(store, items, watches, {
		now,
		accounts: [
			{ channel: 'gmail', account: 'daniel@example.com', label: 'personal' },
			{ channel: 'gmail', account: 'daniel@greymass.com', label: 'greymass' },
			{ channel: 'gmail', account: 'admin@example.com', label: 'admin' }
		]
	});

	expect(service.accounts()).toHaveLength(3);
	expect(service.accounts('gmail').map((a) => a.label)).toEqual(['personal', 'greymass', 'admin']);
	expect(service.accounts('slack')).toEqual([]);

	const watch = service.add({
		itemId: 'xbzn1r0000',
		channel: 'gmail',
		account: 'personal,greymass',
		criteria: { subject: 'Contract' },
		oneShot: false
	});
	const matched = service.applyEvent(watch.id, {
		externalEventId: 'gm-1',
		channel: 'gmail',
		account: 'daniel@greymass.com',
		accountLabel: 'greymass',
		sender: 'legal@partner.com',
		subject: 'Contract signed',
		body: 'All signed.',
		receivedAt: now()
	});
	expect(matched.matched).toBe(true);
	expect(matched.summary).toContain('daniel@greymass.com');

	const excluded = service.applyEvent(watch.id, {
		externalEventId: 'adm-1',
		channel: 'gmail',
		account: 'admin@example.com',
		accountLabel: 'admin',
		sender: 'legal@partner.com',
		subject: 'Contract signed',
		body: 'Admin copy.',
		receivedAt: now()
	});
	expect(excluded.matched).toBe(false);
});
