import { expect, test } from 'vitest';
import {
	initials,
	quotaReset,
	quotaSummary,
	runDay
} from '../../../reports/src/components/projects-sessions/hub-home/hubHomePresentation';
import { quotaPills } from '../../../reports/src/components/projects-sessions/hub-home/hubQuotaPills';
import {
	quotaWindows,
	shortLine
} from '../../../reports/src/components/projects-sessions/hub-home/hubQuotaWindows';
import type { HomeSubscription } from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';

const now = Date.parse('2026-11-21T22:30:00Z');

function subscription(left: number[], readAt = new Date(now - 120_000).toISOString()) {
	return {
		id: `sub-${left.join('-')}`,
		provider: 'codex',
		plan: null,
		account: null,
		readAt,
		limits: left.map((value, index) => ({
			id: `limit-${index}`,
			label: 'Weekly',
			left: value,
			resetsAt: null as string | null
		})),
		credits: null,
		history: [],
		agents: []
	} satisfies HomeSubscription;
}

test('avatar initials use the first and last word of the agent name', () => {
	expect(['Chief of Staff', 'Grok Bot', 'Research', 'Release bot'].map(initials)).toEqual([
		'CS',
		'GB',
		'R',
		'RB'
	]);
});

test('reset lines name the reset clock time and the countdown', () => {
	expect(quotaReset('2026-11-22T01:10:00Z', now)).toBe('Resets 01:10 · in 2h 40m');
	expect(quotaReset('2026-11-23T09:00:00Z', now)).toBe('Resets Mon 09:00 · in 1d 10h');
	expect(quotaReset(null, now)).toBe('Reset time unknown');
});

test('schedule days beyond tomorrow carry their weekday', () => {
	expect(runDay('2026-11-21T23:00:00Z', now)).toBe('Today');
	expect(runDay('2026-11-22T09:00:00Z', now)).toBe('Tomorrow');
	expect(runDay('2026-11-23T10:00:00Z', now)).toBe('Mon 23 Nov');
});

test('the quota dialog summary counts subscriptions and readable low limits', () => {
	const stale = new Date(now - 3 * 3_600_000).toISOString();
	expect(quotaSummary([subscription([64, 18]), subscription([85])], now)).toBe(
		'2 subscriptions · 1 running low'
	);
	expect(quotaSummary([subscription([64])], now)).toBe('1 subscription · all OK');
	expect(quotaSummary([subscription([0, 18])], now)).toBe(
		'1 subscription · 1 out of quota · 1 running low'
	);
	expect(quotaSummary([subscription([5], stale)], now)).toBe('1 subscription · all OK');
	expect(quotaSummary([], now)).toBe('No subscriptions yet');
});

test('an empty limit names its Lisbon reset, in summer time too, or says it is unknown', () => {
	const summer = Date.parse('2026-07-01T08:00:00Z');
	const pill = (resetsAt: string | null) => {
		const codex = subscription([0], new Date(summer - 120_000).toISOString());
		codex.limits = [{ ...codex.limits[0], resetsAt }];
		return quotaPills([codex], summer).find((entry) => entry.id === codex.id)!;
	};
	expect(pill('2026-07-01T09:39:00Z')).toMatchObject({
		level: 'out',
		text: 'Codex weekly · resets Wed 1 Jul 10:39 Lisbon'
	});
	expect(pill(null).text).toBe('Codex weekly · reset time unknown');
	expect(pill('2026-07-01T07:00:00Z').text).toBe('Codex weekly · reset due');
});

test('a Codex quota pill includes the formatted credits balance when present', () => {
	const codex = { ...subscription([0]), credits: '21594.3483865000' };
	const [pill] = quotaPills([codex], now).filter((entry) => entry.provider === 'codex');
	expect(pill.text).toBe('Codex weekly · reset time unknown · 21,594 credits');
	expect(pill.meaning).toContain('Codex credits balance: 21,594.');
});

test('model limits stay out of a pill until they run low, and then lead it', () => {
	const claude = {
		...subscription([]),
		id: 'claude',
		provider: 'claude' as const,
		limits: [
			{ id: 'session', label: '5-hour window', left: 62, resetsAt: null },
			{ id: 'weekly-opus', label: 'Weekly Opus', left: 4, resetsAt: null },
			{ id: 'weekly-sonnet', label: 'Weekly Sonnet', left: 90, resetsAt: null }
		]
	};
	const [pill, codex] = quotaPills([claude], now);
	expect(pill).toMatchObject({
		level: 'critical',
		text: 'Claude weekly Opus 4% left · 5h 62% left'
	});
	expect(pill.meaning).toContain(
		'Claude weekly Opus: Anthropic Claude Code subscription weekly limit for Opus.'
	);
	expect(codex).toMatchObject({ level: null, text: 'Codex usage unknown' });
});

const limit = (id: string, label: string, left: number, resetsAt: string | null = null) => ({
	id,
	label,
	left,
	resetsAt
});

test('the Antigravity card keeps its Gemini and Claude/GPT limits in one subscription', () => {
	const gemini = {
		...subscription([], new Date(now).toISOString()),
		id: 'gemini',
		provider: 'gemini' as const,
		limits: [
			limit('weekly', 'Weekly · Gemini', 99.99),
			limit('session', '5-hour · Gemini', 99.98),
			limit('weekly-claude-gpt', 'Weekly · Claude and GPT', 100),
			limit('session-claude-gpt', '5-hour · Claude and GPT', 100)
		]
	};
	const windows = quotaWindows(gemini.provider, gemini.limits);
	expect(windows.main).toMatchObject({ id: 'weekly', left: 99.99 });
	expect(windows.short).toMatchObject({ id: 'session', left: 99.98 });
	expect(windows.others.map(({ id }) => id)).toEqual(['weekly-claude-gpt', 'session-claude-gpt']);
	expect(quotaPills([gemini], now).at(-1)?.text).toBe('Gemini weekly 99.99% left · 5h 99.98% left');
});

test('the weekly all-model limit is each main reading and the 5-hour one is secondary', () => {
	const claude = quotaWindows('claude', [
		limit('session', '5-hour window', 91),
		limit('weekly', 'Weekly', 64),
		limit('weekly-opus', 'Weekly Opus', 4)
	]);
	expect(claude.main).toMatchObject({ id: 'weekly', label: 'Current week (all models)', left: 64 });
	expect(claude.short?.id).toBe('session');
	expect(claude.others.map((entry) => entry.id)).toEqual(['weekly-opus']);
	const codex = quotaWindows('codex', [
		limit('primary', '5-hour window', 70),
		limit('secondary', 'Weekly', 98)
	]);
	expect(codex.main).toMatchObject({ label: 'Weekly', left: 98 });
	expect(codex.short?.left).toBe(70);
});

test('without a weekly reading the 5-hour one never takes its place', () => {
	const only = quotaWindows('claude', [limit('session', '5-hour window', 91)]);
	expect(only.main).toBeUndefined();
	expect(only.short?.left).toBe(91);
});

test('the 5-hour line names what is left and its Lisbon reset time', () => {
	const line = (left: number, resetsAt: string | null) =>
		shortLine(limit('session', '5-hour window', left, resetsAt), now);
	expect(line(91, '2026-11-22T01:50:00Z')).toBe('5-hour: 91% left, resets 01:50');
	expect(line(8, '2026-11-22T01:50:00Z')).toBe('5-hour: 8% left, resets 01:50 · Almost out');
	expect(line(0, null)).toBe('5-hour: 0% left, reset time unknown · Out of quota');
	expect(line(50, '2026-11-21T22:00:00Z')).toBe('5-hour: 50% left, reset due');
});

test('a weekly reset inside a day still names its day', () => {
	expect(quotaReset('2026-11-22T09:00:00Z', now, true)).toBe('Resets Sun 09:00 · in 10h 30m');
});

test('a header pill leads with the weekly reading, then the 5-hour one', () => {
	const claude = {
		...subscription([]),
		id: 'claude',
		provider: 'claude' as const,
		limits: [limit('session', '5-hour window', 62), limit('weekly', 'Weekly', 41)]
	};
	expect(quotaPills([claude], now)[0].text).toBe('Claude weekly 41% left · 5h 62% left');
});

test('mockup quota fixture emits canonical limit ids so QuotaFactory computes headroom', async () => {
	const { quotas } = await import('../../tests/e2e/hub-home-fixture-quota');
	const { mockup } = await import('../../tests/e2e/hub-home-fixture-data');
	const { quotaSummary: meterSummary } =
		await import('../../../reports/src/lib/projects-sessions/hub-home/QuotaFactory');
	const subs = quotas(mockup('default'));
	expect(subs[0].limits.map((limit) => limit.id)).toEqual(['session', 'weekly', 'weekly-fable']);
	expect(subs[1].limits.map((limit) => limit.id)).toEqual(['session', 'weekly']);
	expect(meterSummary(subs, now).left).toBe(30);
});
