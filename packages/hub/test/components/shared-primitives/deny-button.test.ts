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

test('DenyButton shows the label it is given', () => {
	const first = render(DenyButton, { props: { label: 'Deny' } });
	const second = render(DenyButton, { props: { label: 'Decline', disabled: true } });
	expect(visibleText(first.body)).toBe('Deny');
	expect(visibleText(second.body)).toBe('Decline');
	expect(second.body).toContain('disabled');
});
