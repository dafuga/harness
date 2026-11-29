import { expect, test } from 'vitest';
import {
	cosChatPending,
	cosChatStatus
} from '../../../src/components/projects-sessions/hub-home/cosChatEntries';
import type { HomeMessage } from '../../../src/lib/projects-sessions/hub-home/hubHome.types';

test('keeps a busy message visible until Claude echoes it and shows the next pending send', () => {
	const at = '2026-11-29T17:58:00.000Z';
	const sent: HomeMessage = {
		id: 'first',
		at,
		from: 'you',
		messageId: 'abcde12345-0123abcd',
		status: 'stored',
		reason: 'Digest session is not idle',
		text: 'First'
	};
	const later: HomeMessage = {
		...sent,
		id: 'second',
		messageId: 'abcde12345-0123abce',
		reason: undefined,
		text: 'Second with sk-' + 'X'.repeat(24)
	};
	expect(cosChatStatus(sent)).toBe('Queued');
	expect(cosChatStatus(later)).toBe('Sending…');
	expect(cosChatStatus({ ...sent, status: 'delivered' })).toBe('Delivered');
	expect(
		cosChatPending(
			{
				connected: true,
				entries: [{ id: 'echo', kind: 'daniel', at, messageId: sent.messageId, text: sent.text }]
			},
			[sent, later]
		)
	).toEqual([{ ...later, text: 'Second with [redacted]' }]);
});
