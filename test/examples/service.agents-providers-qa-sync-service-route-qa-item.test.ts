import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { routeQaItem } from '../../src/services/agents-providers/qa-sync-service/routeQaItem';

const record = (state: string, cases: Parameters<typeof recordExampleCases>[1]) =>
	recordExampleCases(
		{
			unitId: 'service.agents-providers-qa-sync-service-route-qa-item',
			symbol: 'routeQaItem',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);

test('Routes to the one item that names only that issue', () => {
	const items = [
		{ id: 'a', title: 'Fix #12' },
		{ id: 'b', title: 'Batch #12 #13' },
		{ id: 'inbox', title: '#12' }
	];
	const route = routeQaItem(items, 12, 'inbox');

	expect(route).toEqual({ item: 'a', routing: [] });
	record('single-owner-gets-the-note', [
		{
			name: 'one item names only #12; the batch item and the inbox item are not owners',
			input: { items, issue: 12, inboxItem: 'inbox' },
			output: route
		}
	]);
});

test('Sends to the inbox when several items own the issue', () => {
	const items = [
		{ id: 'a', title: 'Fix #12' },
		{ id: 'c', title: 'See /issues/12' }
	];
	const route = routeQaItem(items, 12, 'inbox');

	expect(route).toEqual({
		item: 'inbox',
		routing: ['Sent to the inbox: several open items own #12. Related items: a, c.']
	});
	record('several-owners-go-to-inbox', [
		{
			name: 'two items each name only #12, one by #12 and one by an issue URL',
			input: { items, issue: 12, inboxItem: 'inbox' },
			output: route
		}
	]);
});

test('Sends to the inbox when no item is only about the issue', () => {
	const batchItems = [
		{ id: 'b', title: 'Batch #12 #13' },
		{ id: 'd', title: 'Fix #120' }
	];
	const batchRoute = routeQaItem(batchItems, 12, 'inbox');
	const emptyRoute = routeQaItem([], 99, 'inbox');

	expect(batchRoute).toEqual({
		item: 'inbox',
		routing: ['Sent to the inbox: no open item is only about #12. Related items: b.']
	});
	expect(emptyRoute).toEqual({
		item: 'inbox',
		routing: ['Sent to the inbox: no open item is only about #99.']
	});
	record('no-owner-goes-to-inbox', [
		{
			name: 'a batch item names #12 with another issue and a near-miss #120 does not match',
			input: { items: batchItems, issue: 12, inboxItem: 'inbox' },
			output: batchRoute
		},
		{
			name: 'an empty item list sends the issue to the inbox with no related items',
			input: { items: [], issue: 99, inboxItem: 'inbox' },
			output: emptyRoute
		}
	]);
});
