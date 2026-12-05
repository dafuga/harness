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
	expect(body).toContain('type="button"');
	expect(body).not.toContain('disabled');
	expect(body).not.toContain('sign-out-wide');
});

test('SignOutButton shows the wide, unavailable action when requested', () => {
	const { body } = render(SignOutButton, {
		props: { label: 'Log out', variant: 'wide', disabled: true }
	});
	expect(visibleText(body)).toBe('Log out');
	expect(body).toContain('sign-out-wide');
	expect(body).toMatch(/<button\b[^>]*\bdisabled(?:=|\s|>)/);
});
