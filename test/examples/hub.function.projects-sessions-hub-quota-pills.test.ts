import { test } from 'vitest';
import { quotaPills } from '../../packages/reports/src/components/projects-sessions/hub-home/hubQuotaPills';
import type { HomeSubscription } from '../../packages/reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const now = Date.parse('2026-11-29T12:00:00Z');

function claudeSubscription(readAt: string): HomeSubscription {
	return {
		id: 'c1',
		provider: 'claude',
		plan: null,
		account: null,
		readAt,
		limits: [
			{ id: 'five-hour', label: '5-hour', left: 60, resetsAt: null },
			{ id: 'weekly', label: 'Weekly', left: 20, resetsAt: null },
			{ id: 'weekly-opus', label: 'Weekly Opus', left: 80, resetsAt: null }
		],
		credits: null,
		history: [],
		agents: []
	};
}

test('Shows unknown pills when no subscription reads', () => {
	const input = { subscriptions: [], now };
	const output = quotaPills(input.subscriptions, input.now);

	expect(output).toEqual([
		{
			id: 'missing-claude',
			provider: 'claude',
			level: null,
			word: null,
			text: 'Claude usage unknown',
			meaning: 'Claude: no Claude Code reading from the last hour, so what is left is unknown.'
		},
		{
			id: 'missing-codex',
			provider: 'codex',
			level: null,
			word: null,
			text: 'Codex usage unknown',
			meaning: 'Codex: no Codex reading from the last hour, so what is left is unknown.'
		}
	]);
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-quota-pills',
			symbol: 'quotaPills',
			state: 'shows-unknown-pills-when-no-subscription-reads',
			evidence: 'examples-cases',
			file: 'shows-unknown-pills-when-no-subscription-reads.json'
		},
		[{ name: 'no subscription readings at noon UTC', input, output }]
	);
});

test('Leads with the worst limit and hides a healthy model weekly limit', () => {
	const subscription = claudeSubscription('2026-11-29T11:30:00Z');
	const input = { subscriptions: [subscription], now };
	const output = quotaPills(input.subscriptions, input.now);

	expect(output[0]).toEqual({
		id: 'c1',
		provider: 'claude',
		level: 'low',
		word: 'Low',
		text: 'Claude weekly 20% left · 5h 60% left',
		meaning:
			'Claude weekly: Anthropic Claude Code subscription weekly limit. Claude 5h: Anthropic Claude Code subscription 5-hour limit.'
	});
	expect(output[1].id).toBe('missing-codex');
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-quota-pills',
			symbol: 'quotaPills',
			state: 'leads-with-the-worst-limit-and-hides-healthy-model-weekly',
			evidence: 'examples-cases',
			file: 'leads-with-the-worst-limit-and-hides-healthy-model-weekly.json'
		},
		[{ name: 'recent Claude reading with one low and one healthy weekly limit', input, output }]
	);
});

test('Treats a stale reading as unknown', () => {
	const subscription = claudeSubscription('2026-11-29T09:00:00Z');
	const input = { subscriptions: [subscription], now };
	const output = quotaPills(input.subscriptions, input.now);

	expect(output[0]).toMatchObject({
		id: 'c1',
		level: null,
		word: null,
		text: 'Claude usage unknown'
	});
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-quota-pills',
			symbol: 'quotaPills',
			state: 'treats-a-stale-reading-as-unknown',
			evidence: 'examples-cases',
			file: 'treats-a-stale-reading-as-unknown.json'
		},
		[{ name: 'Claude reading from three hours before now', input, output }]
	);
});
