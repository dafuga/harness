import { expect, test } from 'vitest';
import {
	hubUsageCoverage,
	hubUsageRows
} from '../../../reports/src/components/projects-sessions/hub-home/hubUsageRows';

const row = (tokens: number, weight: number, unpricedTokens = 0) => ({
	tokens,
	weight,
	unpricedTokens
});

test('usage rows show each estimated share, readable tokens and the task title', () => {
	const rows = hubUsageRows(
		{
			models: [
				{ model: 'Claude Opus', ...row(1_250_000, 995) },
				{ model: 'Claude Haiku', ...row(900, 5) },
				{ model: 'Other models', ...row(40, 0, 40) }
			],
			consumers: [
				{ session: 'aaaaaaaa', itemId: 'c0nxdqvtqw', ...row(10, 750) },
				{ session: 'bbbbbbbb', itemId: 'zzzzzzzzzz', ...row(10, 249) },
				{ session: 'cccccccccc', ...row(10, 1) }
			]
		},
		new Map([['c0nxdqvtqw', 'Quota analytics']])
	);

	expect(rows.models.map(({ share, tokens }) => [share, tokens])).toEqual([
		['100%', '1.3M tokens'],
		['<1%', '900 tokens'],
		['No price', '40 tokens']
	]);
	expect(rows.consumers.map(({ name }) => name)).toEqual([
		'Quota analytics',
		'Task zzzzzz',
		'Session cccccc, no task'
	]);
});

test('coverage names every computer that is missing from the totals', () => {
	expect(
		hubUsageCoverage([
			{ node: 'one', state: 'recent', sources: ['claude'] },
			{ node: 'two', state: 'stale', sources: ['claude'] },
			{ node: 'three', state: 'unavailable', sources: [] }
		])
	).toEqual([
		'Counted: one.',
		'Not counted, last reading is over 10 minutes old: two.',
		'Not counted, no reading: three.'
	]);
});
