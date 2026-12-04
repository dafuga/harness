import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PrimaryActionButton from '../../../src/components/shared-primitives/PrimaryActionButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PrimaryActionButton shows the text it is given', () => {
	const first = render(PrimaryActionButton, { props: { label: 'Invite someone' } });
	expect(visibleText(first.body)).toBe('Invite someone');

	const second = render(PrimaryActionButton, { props: { label: 'Send a new invite' } });
	expect(visibleText(second.body)).toBe('Send a new invite');
});
