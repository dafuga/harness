import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import FilterOptionButton from '../../../src/components/shared-primitives/FilterOptionButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('FilterOptionButton shows its design', () => {
	const first = render(FilterOptionButton, { props: { label: 'All', selected: true } });
	expect(visibleText(first.body)).toBe('All');

	const second = render(FilterOptionButton, { props: { label: 'Technical', selected: false } });
	expect(visibleText(second.body)).toBe('Technical');
});
