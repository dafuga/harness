import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import OnHomeChip, { example } from '../../../src/components/shared-primitives/OnHomeChip.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('OnHomeChip shows its design with the example props', () => {
	const { body } = render(OnHomeChip, { props: example });
	expect(visibleText(body)).toBe('On Home');
});

test('OnHomeChip shows the text a caller passes', () => {
	const { body } = render(OnHomeChip, { props: { text: 'Shared list' } });
	expect(visibleText(body)).toBe('Shared list');
});
