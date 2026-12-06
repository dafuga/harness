import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { claudeSubscription } from '../../packages/desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/claudeQuotaSource';
import type { ClaudeUsage } from '../../packages/desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/claudeQuotaSource.types';

test('Reads the limits list into left percentages', () => {
	const usage: ClaudeUsage = {
		limits: [
			{ kind: 'session', percent: 30, resets_at: '2026-11-29T15:00:00Z' },
			{
				kind: 'weekly_scoped',
				scope: { model: { display_name: 'Opus 5' } },
				percent: 12.4,
				resets_at: null
			}
		]
	};
	const now = Date.parse('2026-11-29T12:00:00Z');
	const subscription = claudeSubscription(usage, 'max', now);
	expect(subscription).toEqual({
		id: 'claude',
		provider: 'claude',
		plan: 'Max',
		account: null,
		readAt: '2026-11-29T12:00:00.000Z',
		limits: [
			{ id: 'session', label: '5-hour window', left: 70, resetsAt: '2026-11-29T15:00:00.000Z' },
			{ id: 'weekly-opus-5', label: 'Weekly Opus 5', left: 88, resetsAt: null }
		],
		credits: null,
		history: [],
		agents: []
	});
	recordExampleCases(
		{
			unitId:
				'desktop.module.development-tooling-desktop-initialization-tracker-overview-publisher-claude-quota-source',
			symbol: 'claudeSubscription',
			state: 'reads-the-limits-list-into-left-percentages',
			evidence: 'examples-cases',
			file: 'reads-the-limits-list-into-left-percentages.json'
		},
		[
			{
				name: 'session and scoped weekly limits with plan max',
				input: { usage, plan: 'max', now },
				output: subscription
			}
		]
	);
});

test('Falls back to window keys and clamps usage', () => {
	const usage: ClaudeUsage = {
		five_hour: { utilization: 120, resets_at: '2026-11-29T15:00:00Z' },
		seven_day: { utilization: -5, resets_at: 'not a date' }
	};
	const now = Date.parse('2026-11-29T12:00:00Z');
	const subscription = claudeSubscription(usage, null, now);
	expect(subscription?.plan).toBeNull();
	expect(subscription?.limits).toEqual([
		{ id: 'session', label: '5-hour window', left: 0, resetsAt: '2026-11-29T15:00:00.000Z' },
		{ id: 'weekly', label: 'Weekly', left: 100, resetsAt: null }
	]);
	recordExampleCases(
		{
			unitId:
				'desktop.module.development-tooling-desktop-initialization-tracker-overview-publisher-claude-quota-source',
			symbol: 'claudeSubscription',
			state: 'falls-back-to-window-keys-and-clamps-usage',
			evidence: 'examples-cases',
			file: 'falls-back-to-window-keys-and-clamps-usage.json'
		},
		[
			{
				name: 'window keys with out-of-range utilization and invalid reset',
				input: { usage, plan: null, now },
				output: subscription
			}
		]
	);
});

test('Returns null without any readable limit', () => {
	const empty: ClaudeUsage = {};
	const unscoped: ClaudeUsage = {
		limits: [{ kind: 'weekly_scoped', percent: 10, resets_at: null }]
	};
	const emptyResult = claudeSubscription(empty, 'pro', 0);
	const unscopedResult = claudeSubscription(unscoped, 'pro', 0);
	expect(emptyResult).toBeNull();
	expect(unscopedResult).toBeNull();
	recordExampleCases(
		{
			unitId:
				'desktop.module.development-tooling-desktop-initialization-tracker-overview-publisher-claude-quota-source',
			symbol: 'claudeSubscription',
			state: 'returns-null-without-any-readable-limit',
			evidence: 'examples-cases',
			file: 'returns-null-without-any-readable-limit.json'
		},
		[
			{
				name: 'empty usage reply',
				input: { usage: empty, plan: 'pro', now: 0 },
				output: emptyResult
			},
			{
				name: 'scoped limit without a model name',
				input: { usage: unscoped, plan: 'pro', now: 0 },
				output: unscopedResult
			}
		]
	);
});
