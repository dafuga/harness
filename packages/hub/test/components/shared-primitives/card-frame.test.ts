import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CardFrame from '../../../src/components/shared-primitives/CardFrame.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('CardFrame shows its label, count and detail from two different prop sets', () => {
	const design = render(CardFrame, {
		props: { label: 'Needs you', count: '3', detail: 'Oldest waiting 40 min' }
	});
	expect(visibleText(design.body)).toBe('Needs you 3 Oldest waiting 40 min');

	const other = render(CardFrame, {
		props: { label: 'Ready to merge', count: '12', detail: 'Newest 5 min ago' }
	});
	expect(visibleText(other.body)).toBe('Ready to merge 12 Newest 5 min ago');
});
