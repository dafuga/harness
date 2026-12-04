import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SocialSignInButton from '../../../src/components/shared-primitives/SocialSignInButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('SocialSignInButton shows the label it is given', () => {
	const { body } = render(SocialSignInButton, { props: { label: 'Sign in with Google' } });
	expect(visibleText(body)).toBe('Sign in with Google');
});

test('SocialSignInButton shows a different label when given different props', () => {
	const { body } = render(SocialSignInButton, { props: { label: 'Continue with Google' } });
	expect(visibleText(body)).toBe('Continue with Google');
});
