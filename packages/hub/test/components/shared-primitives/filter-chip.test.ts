import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import FilterChip from '../../../src/components/shared-primitives/FilterChip.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('FilterChip shows its label followed by its count', () => {
	const first = render(FilterChip, { props: { label: 'All', count: '6' } });
	expect(visibleText(first.body)).toBe('All 6');

	const second = render(FilterChip, { props: { label: 'Routines', count: '5' } });
	expect(visibleText(second.body)).toBe('Routines 5');
});
