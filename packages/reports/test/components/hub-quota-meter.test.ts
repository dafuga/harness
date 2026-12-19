import { expect, test } from 'vitest';
import { quotaSummary } from '../../src/lib/projects-sessions/hub-home/QuotaFactory';
import type { HomeSubscription } from '../../src/lib/projects-sessions/hub-home/hubHome.types';

const now = Date.parse('2026-12-19T18:00:00Z');
function reading(id: string, left: number, age = 0): HomeSubscription {
	return {
		id,
		provider: 'codex',
		plan: null,
		account: 'not-for-display',
		credits: null,
		readAt: new Date(now - age).toISOString(),
		agents: [],
		history: [],
		limits: [{ id: 'weekly', label: 'Weekly', left, resetsAt: new Date(now + 60000).toISOString() }]
	};
}

test('the headline rounds the mean of newest valid weekly readings per subscription', () => {
	const summary = quotaSummary(
		[reading('one', 16), reading('one', 99, 1000), reading('two', 51)],
		now
	);
	expect(summary.left).toBe(34);
	expect(summary.rows.map((r) => r.weekly)).toEqual([16, 51]);
	expect(summary.low).toBe(true);
	expect(JSON.stringify(summary)).not.toContain('not-for-display');
});

test('session, stale, future, expired and malformed readings never become weekly headroom', () => {
	const session = reading('session', 78);
	session.limits[0].id = 'session';
	session.limits[0].label = '5-hour';
	const expired = reading('expired', 80);
	expired.limits[0].resetsAt = new Date(now).toISOString();
	const rows = [
		session,
		reading('stale', 91, 3600001),
		reading('future', 55, -1),
		expired,
		reading('broken', 101)
	];
	expect(quotaSummary(rows, now).left).toBeNull();
	expect(quotaSummary(rows, now).rows[0].session).toBe(78);
	expect(quotaSummary([...rows, reading('zero', 0)], now).left).toBe(0);
	expect(quotaSummary(null, now).left).toBeNull();
	expect(quotaSummary([reading('boundary', 20)], now).low).toBe(false);
});
