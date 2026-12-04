import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SignedInStatusBadge from '../../../src/components/shared-primitives/SignedInStatusBadge.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('SignedInStatusBadge shows the design example', () => {
	const { body } = render(SignedInStatusBadge, {
		props: { name: 'Daniel Fugere', status: 'Signed in with Google' }
	});
	expect(visibleText(body)).toBe('Daniel Fugere Signed in with Google');
});

test('SignedInStatusBadge shows the name and status it is given', () => {
	const { body } = render(SignedInStatusBadge, {
		props: { name: 'Ada Lovelace', status: 'Signed in with email' }
	});
	expect(visibleText(body)).toBe('Ada Lovelace Signed in with email');
});
