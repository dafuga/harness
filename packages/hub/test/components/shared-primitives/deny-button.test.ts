import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DenyButton from '../../../src/components/shared-primitives/DenyButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DenyButton shows the label it is given as its button text', () => {
	const deny = render(DenyButton, { props: { label: 'Deny' } });
	expect(visibleText(deny.body)).toBe('Deny');

	const decline = render(DenyButton, { props: { label: 'Decline' } });
	expect(visibleText(decline.body)).toBe('Decline');
});
