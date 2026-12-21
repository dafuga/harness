import { expect, test } from 'vitest';
import {
	QUOTA_PROVIDERS,
	quotaForHome,
	quotaSummary,
	type QuotaProvider,
	type QuotaReading
} from '../../src/lib/projects-sessions/hub-home/QuotaFactory';

const now = Date.parse('2026-12-19T18:00:00Z');
function reading(
	id: string,
	left: number,
	age = 0,
	provider: QuotaProvider = 'codex'
): QuotaReading {
	return {
		id,
		provider,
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
	expect(summary.missing).toEqual(['claude', 'gemini', 'meta']);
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
	expect(quotaSummary(rows, now).rows.map((r) => r.status)).toEqual([
		'available',
		'stale',
		'stale',
		'not-measured',
		'not-measured'
	]);
	expect(quotaSummary(rows, now).rows[0].session).toBe(78);
	expect(quotaSummary([...rows, reading('zero', 0)], now).left).toBe(0);
	expect(quotaSummary(null, now).left).toBeNull();
	expect(quotaSummary([reading('boundary', 20)], now).low).toBe(false);
});

test('missing providers including Meta stay explicit and unknown providers are dropped', () => {
	expect(quotaSummary(null, now).missing).toEqual([...QUOTA_PROVIDERS]);
	expect(quotaSummary([], now).missing).toEqual([...QUOTA_PROVIDERS]);
	const all = QUOTA_PROVIDERS.map((provider) => ({
		...reading(`${provider}-sub`, 60, 0, provider),
		extraSecret: 'must-not-leak'
	}));
	const full = quotaSummary(all, now);
	expect(full.left).toBe(60);
	expect(full.missing).toEqual([]);
	expect(full.rows.map((r) => r.provider)).toEqual([...QUOTA_PROVIDERS]);
	expect(JSON.stringify(full)).not.toContain('must-not-leak');

	const unknown = { ...reading('u', 42), provider: 'openai' } as unknown as QuotaReading;
	const filtered = quotaSummary([reading('m', 80, 0, 'meta'), unknown], now);
	expect(filtered.left).toBe(80);
	expect(filtered.rows.map((r) => r.provider)).toEqual(['meta']);
	expect(filtered.missing).toEqual(['claude', 'codex', 'gemini']);
});

test('an older linked snapshot cannot hide fresh owner readings or double count a subscription', () => {
	const source = (left: number, age: number) => ({
		...reading('subscription', left, age),
		provider: 'codex' as const
	});
	const cached = source(7, 3_600_001);
	const latest = source(54, 30_000);
	const project = (a: typeof cached, b: typeof cached) => quotaForHome([a], [b], now);
	expect(quotaSummary(project(cached, latest), now).left).toBe(54);
	expect(project(latest, cached)).toEqual([latest]);
	expect(project(latest, source(99, -1))).toEqual([latest]);
	expect(quotaForHome(null, [latest], now)).toEqual([latest]);
	expect(quotaForHome(null, null, now)).toBeNull();
	expect(quotaForHome([], null, now)).toEqual([]);
	expect(cached.limits[0].left).toBe(7);
});

test('non-canonical limit ids fall back only to exact weekly/session labels', () => {
	const fallback = {
		...reading('fallback', 60, 0, 'claude'),
		limits: [
			{
				id: 'limit-0',
				label: '5-hour session',
				left: 72,
				resetsAt: new Date(now + 60000).toISOString()
			},
			{
				id: 'limit-1',
				label: 'Weekly · all models',
				left: 60,
				resetsAt: new Date(now + 60000).toISOString()
			}
		]
	};
	const summary = quotaSummary([fallback], now);
	expect(summary.left).toBe(60);
	expect(summary.rows[0].session).toBe(72);

	const modelOnly = {
		...reading('model-only', 80, 0, 'claude'),
		limits: [
			{
				id: 'limit-0',
				label: '5-hour session',
				left: 55,
				resetsAt: new Date(now + 60000).toISOString()
			},
			{
				id: 'limit-2',
				label: 'Weekly · Fable',
				left: 80,
				resetsAt: new Date(now + 60000).toISOString()
			}
		]
	};
	const denied = quotaSummary([modelOnly], now);
	expect(denied.left).toBeNull();
	expect(denied.rows[0].session).toBe(55);
});
