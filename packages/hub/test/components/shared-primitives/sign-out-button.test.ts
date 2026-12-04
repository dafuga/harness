import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SignOutButton from '../../../src/components/shared-primitives/SignOutButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('SignOutButton shows its design', () => {
	const { body } = render(SignOutButton, { props: { label: 'Sign out' } });
	expect(visibleText(body)).toBe('Sign out');
});

test('SignOutButton shows the label it is given', () => {
	const { body } = render(SignOutButton, { props: { label: 'Log out' } });
	expect(visibleText(body)).toBe('Log out');
});
