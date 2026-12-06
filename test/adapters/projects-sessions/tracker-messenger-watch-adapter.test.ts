import { describe, expect, it } from 'vitest';
import { TrackerMessengerWatchAdapter } from '../../../src/adapters/projects-sessions/TrackerMessengerWatchAdapter';
import type { MessengerNotificationRecord } from '../../../src/adapters/projects-sessions/TrackerMessengerWatchAdapter.types';
import type { TrackerWatch } from '../../../src/repositories/projects-sessions/TrackerWatchRepository.types';

function messengerWatch(overrides: Partial<TrackerWatch> = {}): TrackerWatch {
	return {
		id: 'w_msg1',
		itemId: 'item123456',
		channel: 'messenger',
		account: '',
		criteria: { sender: 'Alex' },
		unblockOnReply: true,
		oneShot: true,
		cursor: '100',
		state: 'active',
		createdAt: Date.UTC(2026, 11, 6, 12, 0, 0),
		updatedAt: Date.UTC(2026, 11, 6, 12, 0, 0),
		triggeredAt: null,
		...overrides
	};
}

describe('TrackerMessengerWatchAdapter', () => {
	it('matches Messenger notifications after rec_id cursor, skips non-Messenger apps, and redacts secrets', async () => {
		const queriedAfter: number[] = [];
		const records: MessengerNotificationRecord[] = [
			{
				recId: 101,
				app: 'com.google.Chrome',
				title: 'GitHub',
				subtitle: 'github.com',
				body: 'Non-Messenger Chrome notification should be ignored',
				deliveredAtMs: Date.UTC(2026, 11, 6, 12, 1, 0)
			},
			{
				recId: 102,
				app: 'com.google.Chrome',
				title: 'Alex Rivera',
				subtitle: 'messenger.com',
				body: 'Confirmed for tomorrow! Login code is 991122 and token xoxb-1234567890-abcdef.',
				deliveredAtMs: Date.UTC(2026, 11, 6, 12, 2, 0)
			},
			{
				recId: 103,
				app: 'com.facebook.archon',
				title: 'Messenger',
				subtitle: '',
				body: 'Alex Rivera: Also sent the address.',
				deliveredAtMs: Date.UTC(2026, 11, 6, 12, 3, 0)
			}
		];

		const adapter = new TrackerMessengerWatchAdapter({
			readNotifications: async (afterRecId) => {
				queriedAfter.push(afterRecId);
				return records.filter((r) => r.recId > afterRecId);
			}
		});

		const result = await adapter.poll([messengerWatch()]);
		expect(queriedAfter).toEqual([100]);
		expect(result.error).toBeUndefined();
		expect(result.events).toHaveLength(2);
		expect(result.events[0]?.event.externalEventId).toBe('usernoted:102');
		expect(result.events[0]?.redacted.summary).toContain('Confirmed for tomorrow');
		expect(result.events[0]?.redacted.summary).not.toContain('991122');
		expect(result.events[0]?.redacted.summary).not.toContain('xoxb-');
		expect(result.events[1]?.event.externalEventId).toBe('usernoted:103');
		expect(result.cursors.w_msg1).toBe('103');
	});

	it('returns a retryable error when the read-only notification reader fails', async () => {
		const adapter = new TrackerMessengerWatchAdapter({
			readNotifications: async () => {
				throw new Error('usernoted db busy');
			}
		});
		const result = await adapter.poll([messengerWatch()]);
		expect(result.events).toHaveLength(0);
		expect(result.error?.retryable).toBe(true);
		expect(result.error?.message).toContain('usernoted db busy');
	});
});
