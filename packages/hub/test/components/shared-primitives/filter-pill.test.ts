import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import FilterPill from '../../../src/components/shared-primitives/FilterPill.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('FilterPill shows the project name and its count', () => {
	const { body } = render(FilterPill, {
		props: { label: 'All projects', count: '17', selected: true }
	});
	expect(visibleText(body)).toBe('All projects 17');

	const shop = render(FilterPill, {
		props: { label: 'Shop site', count: 4, selected: false }
	});
	expect(visibleText(shop.body)).toBe('Shop site 4');
});
