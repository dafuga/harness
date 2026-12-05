import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubSignInSignInHelperText from '../../../src/components/planning-collaboration/HubSignInSignInHelperText.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubSignInSignInHelperText shows its design', () => {
	const { body } = render(HubSignInSignInHelperText, {
		props: { text: 'Use the same Google account on your phone and computer.' }
	});
	expect(visibleText(body)).toBe('Use the same Google account on your phone and computer.');
});

test('HubSignInSignInHelperText shows the text it is given', () => {
	const { body } = render(HubSignInSignInHelperText, {
		props: { text: 'Sign in on both devices with one account.' }
	});
	expect(visibleText(body)).toBe('Sign in on both devices with one account.');
});
