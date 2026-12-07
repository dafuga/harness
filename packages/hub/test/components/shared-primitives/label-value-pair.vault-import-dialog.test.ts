import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import LabelValuePair from '../../../src/components/shared-primitives/LabelValuePair.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('the list row shows its label, then its value, on one line', () => {
	const source = render(LabelValuePair, {
		props: { label: 'Source', value: 'Grok Bot', variant: 'list-row' }
	});
	expect(visibleText(source.body)).toBe('Source Grok Bot');
	expect(source.body).toContain('data-variant="list-row"');
});

test('the list row takes its label and value from its props', () => {
	const destination = render(LabelValuePair, {
		props: { label: 'Destination', value: 'Studio Mac', variant: 'list-row' }
	});
	expect(visibleText(destination.body)).toBe('Destination Studio Mac');
	expect(destination.body).not.toContain('Grok Bot');
});
