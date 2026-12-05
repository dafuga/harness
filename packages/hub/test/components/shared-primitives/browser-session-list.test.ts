import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import BrowserSessionList from '../../../src/components/shared-primitives/BrowserSessionList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const designSessions = [
	{
		sourceLabel: 'openai.com - Sign in',
		sourceHref: 'https://openai.com',
		sourceLinked: false,
		host: 'daniel-primary-mbp',
		taskLabel: 'Task',
		task: 'Rotate OpenAI key',
		status: 'live',
		startedLabel: 'Started',
		started: '23:41',
		viewerLabel: 'Open viewer'
	},
	{
		sourceLabel: 'github.com/settings/tokens',
		sourceHref: 'https://github.com/settings/tokens',
		sourceLinked: true,
		host: 'harbor-mbp-2',
		taskLabel: 'Session for',
		task: 'Harness UI Work',
		status: 'idle 6 min',
		startedLabel: 'Started',
		started: '23:12',
		viewerLabel: 'Open viewer'
	},
	{
		sourceLabel: 'staging.buildflexity.com/admin',
		sourceHref: 'https://staging.buildflexity.com/admin',
		sourceLinked: true,
		host: 'daniel-primary-mbp',
		taskLabel: 'Task',
		task: 'BuildFlexity staging deploy',
		status: 'live',
		startedLabel: 'Started',
		started: '22:58',
		viewerLabel: 'Open viewer'
	}
];

const otherSessions = [
	{
		sourceLabel: 'example.org/dashboard',
		sourceHref: 'https://example.org/dashboard',
		sourceLinked: true,
		host: 'test-mbp-9',
		taskLabel: 'Task',
		task: 'Check invoices',
		status: 'idle 2 min',
		startedLabel: 'Started',
		started: '08:15',
		viewerLabel: 'Open viewer'
	}
];

test('BrowserSessionList shows each session card in order', () => {
	const { body } = render(BrowserSessionList, { props: { sessions: designSessions } });
	expect(visibleText(body)).toBe(
		'openai.com - Sign in daniel-primary-mbp Task Rotate OpenAI key live Started 23:41 Open viewer ' +
			'github.com/settings/tokens harbor-mbp-2 Session for Harness UI Work idle 6 min Started 23:12 Open viewer ' +
			'staging.buildflexity.com/admin daniel-primary-mbp Task BuildFlexity staging deploy live Started 22:58 Open viewer'
	);
});

test('BrowserSessionList renders a different set of rows from its props', () => {
	const { body } = render(BrowserSessionList, { props: { sessions: otherSessions } });
	expect(visibleText(body)).toBe(
		'example.org/dashboard test-mbp-9 Task Check invoices idle 2 min Started 08:15 Open viewer'
	);
});
