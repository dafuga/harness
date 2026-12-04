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
	const { body } = render(SignOutButton, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
