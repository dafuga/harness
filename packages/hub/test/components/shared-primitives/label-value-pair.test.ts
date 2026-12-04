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

test('LabelValuePair shows its label stacked above its value', () => {
	const { body } = render(LabelValuePair, { props: { label: 'Needs you', value: '3' } });
	expect(visibleText(body)).toBe('Needs you 3');
});

test('LabelValuePair shows other label and value text from its props', () => {
	const { body } = render(LabelValuePair, { props: { label: 'Quota', value: '95%' } });
	expect(visibleText(body)).toBe('Quota 95%');
});
