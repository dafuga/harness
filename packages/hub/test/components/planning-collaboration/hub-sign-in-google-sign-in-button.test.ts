import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubSignInGoogleSignInButton from '../../../src/components/planning-collaboration/HubSignInGoogleSignInButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubSignInGoogleSignInButton shows the label it is given', () => {
	const first = render(HubSignInGoogleSignInButton, { props: { label: 'Sign in with Google' } });
	expect(visibleText(first.body)).toBe('Sign in with Google');

	const second = render(HubSignInGoogleSignInButton, { props: { label: 'Continue with Google' } });
	expect(visibleText(second.body)).toBe('Continue with Google');
});
