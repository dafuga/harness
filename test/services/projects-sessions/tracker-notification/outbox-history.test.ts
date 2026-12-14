import { test } from 'vitest';
import { expect } from '../../../verificationExpect';
import {
	hasOutboxRow,
	outboxCounts,
	outboxRow,
	sentOutboxRows
} from '../../../../src/services/projects-sessions/tracker-notification-service/outboxHistory';
import type {
	OutboxRow,
	SettledOutbox,
	WebhookPayload
} from '../../../../src/services/projects-sessions/tracker-notification-service/notificationState.types';
import { emptyQueue, start } from './fixture';

function row(key: string, status: OutboxRow['status'], sentAt?: number): OutboxRow {
	const [kind, itemId] = key.split('|');
	return {
		key,
		kind: kind as OutboxRow['kind'],
		itemId,
		payload: {} as WebhookPayload,
		status,
		attempts: 1,
		nextAt: start,
		createdAt: start,
		sentAt
	};
}

const settledRows = [row('blocked|a|1', 'sent', start + 10), row('done|a|2', 'dropped')];
const settled: SettledOutbox = {
	get: (key) => settledRows.find((entry) => entry.key === key),
	sentRows: (itemId, kinds, since = 0) =>
		settledRows.filter(
			(entry) =>
				entry.status === 'sent' &&
				(!itemId || entry.itemId === itemId) &&
				kinds.includes(entry.kind) &&
				entry.createdAt >= since
		),
	summary: () => ({ counts: { sent: 1, dropped: 1 }, lastSent: start + 10 })
};

test('outbox history answers from the loaded rows first, then from settled history', () => {
	const state = { ...emptyQueue(), settledOutbox: settled };
	state.outbox.set('blocked|a|1', row('blocked|a|1', 'sent', start + 20));
	state.outbox.set('needs_daniel|a|3', row('needs_daniel|a|3', 'pending'));
	expect(outboxRow(state, 'blocked|a|1')?.sentAt).toBe(start + 20);
	expect(outboxRow(state, 'done|a|2')?.status).toBe('dropped');
	expect([hasOutboxRow(state, 'done|a|2'), hasOutboxRow(state, 'done|a|9')]).toEqual([true, false]);
	const sent = sentOutboxRows(state, 'a', ['blocked', 'needs_daniel'], start);
	expect(sent.map(({ key, sentAt }) => [key, sentAt])).toEqual([['blocked|a|1', start + 20]]);
	expect(outboxCounts(state)).toEqual({
		counts: { sent: 1, dropped: 1, pending: 1 },
		lastSent: start + 20
	});
});

test('outbox history without a settled store reads only the loaded rows', () => {
	const state = emptyQueue();
	state.outbox.set('blocked|a|1', row('blocked|a|1', 'sent', start + 5));
	expect(sentOutboxRows(state, undefined, ['blocked'])).toHaveLength(1);
	expect(outboxCounts(state)).toEqual({ counts: { sent: 1 }, lastSent: start + 5 });
	expect(hasOutboxRow(state, 'done|a|2')).toBe(false);
});
