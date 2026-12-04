import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ItemList from '../../../src/components/shared-primitives/ItemList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ItemList shows the Needs you group with its three rows', () => {
	const { body } = render(ItemList, {
		props: {
			label: 'Needs you',
			count: '3',
			actionLabel: 'Open Tasks',
			rows: [
				{
					title: 'Approve the Atlas release candidate',
					meta: 'Atlas · asked 40 min ago',
					status: 'Needs you'
				},
				{
					title: 'Pick a name for the Birch beta',
					meta: 'Birch · asked 12 min ago',
					status: 'Needs you'
				},
				{
					title: 'Sign in to the Cedar store account',
					meta: 'Cedar · asked 5 min ago',
					status: 'Needs you'
				}
			]
		}
	});
	expect(visibleText(body)).toBe(
		'Needs you 3 Open Tasks Approve the Atlas release candidate Atlas · asked 40 min ago Needs you Pick a name for the Birch beta Birch · asked 12 min ago Needs you Sign in to the Cedar store account Cedar · asked 5 min ago Needs you'
	);
});

test('ItemList shows a different group with its own rows', () => {
	const { body } = render(ItemList, {
		props: {
			label: 'Blocked',
			count: '1',
			actionLabel: 'Open Tasks',
			rows: [
				{
					title: 'Fix the failing Birch build',
					meta: 'Birch · blocked 2 h ago',
					status: 'Blocked'
				}
			]
		}
	});
	expect(visibleText(body)).toBe(
		'Blocked 1 Open Tasks Fix the failing Birch build Birch · blocked 2 h ago Blocked'
	);
});
