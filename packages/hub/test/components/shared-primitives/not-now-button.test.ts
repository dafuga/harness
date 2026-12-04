import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NotNowButton from '../../../src/components/shared-primitives/NotNowButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('NotNowButton shows the label it is given', () => {
	const first = render(NotNowButton, { props: { label: 'Not now' } });
	expect(visibleText(first.body)).toBe('Not now');

	const second = render(NotNowButton, { props: { label: 'Decline request' } });
	expect(visibleText(second.body)).toBe('Decline request');
});
