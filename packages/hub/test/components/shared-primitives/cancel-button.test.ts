import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CancelButton from '../../../src/components/shared-primitives/CancelButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('CancelButton shows its label from props', () => {
	const first = render(CancelButton, { props: { label: 'Cancel' } });
	expect(visibleText(first.body)).toBe('Cancel');

	const second = render(CancelButton, { props: { label: 'Dismiss' } });
	expect(visibleText(second.body)).toBe('Dismiss');
});
