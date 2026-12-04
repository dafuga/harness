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
	const all = render(FilterChip, { props: { label: 'All', count: '6' } });
	expect(visibleText(all.body)).toBe('All 6');

	const paused = render(FilterChip, { props: { label: 'Paused', count: '1' } });
	expect(visibleText(paused.body)).toBe('Paused 1');
});
