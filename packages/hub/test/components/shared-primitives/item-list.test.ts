import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ItemList, { example } from '../../../src/components/shared-primitives/ItemList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ItemList shows the Needs you group heading and its three rows', () => {
	const { body } = render(ItemList, { props: example as never });
	expect(visibleText(body)).toBe(
		'Needs you 3 Open Tasks ' +
			'Approve the Atlas release candidate Atlas · asked 40 min ago Needs you ' +
			'Pick a name for the Birch beta Birch · asked 12 min ago Needs you ' +
			'Sign in to the Cedar store account Cedar · asked 5 min ago Needs you'
	);
});

test('ItemList shows other props, a warning row tone and a warning box tone', () => {
	const { body } = render(ItemList, {
		props: {
			label: 'Blocked',
			count: '1',
			actionLabel: 'Open Tasks',
			tone: 'warning',
			rows: [
				{
					title: 'Review the Nova staging deploy',
					meta: 'Nova · asked 2 h ago',
					status: 'Blocked',
					tone: 'warning'
				}
			]
		} as never
	});
	expect(visibleText(body)).toBe(
		'Blocked 1 Open Tasks Review the Nova staging deploy Nova · asked 2 h ago Blocked'
	);
	expect(body).toContain('data-tone="warning"');
});
