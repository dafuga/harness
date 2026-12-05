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

test('FilterOptionButton shows the All label and its count', () => {
	const { body } = render(FilterOptionButton, { props: { label: 'All', count: 6 } });
	expect(visibleText(body)).toBe('All 6');
});

test('FilterOptionButton shows a different label and count it is given', () => {
	const { body } = render(FilterOptionButton, { props: { label: 'Paused', count: 1 } });
	expect(visibleText(body)).toBe('Paused 1');
});
