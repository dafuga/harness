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

test('DenyButton shows its design', () => {
	const first = render(DenyButton, { props: { label: 'Deny' } });
	expect(visibleText(first.body)).toBe('Deny');

	const second = render(DenyButton, { props: { label: 'Decline' } });
	expect(visibleText(second.body)).toBe('Decline');
});
