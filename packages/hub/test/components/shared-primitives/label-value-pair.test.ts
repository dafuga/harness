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

test('LabelValuePair shows its label and value', () => {
	const { body } = render(LabelValuePair, {
		props: { label: 'Site', value: 'npmjs.com' } as never
	});
	expect(visibleText(body)).toBe('Site npmjs.com');
});

test('LabelValuePair shows other example data', () => {
	const { body } = render(LabelValuePair, {
		props: { label: 'Time left', value: '3 days' } as never
	});
	expect(visibleText(body)).toBe('Time left 3 days');
});
