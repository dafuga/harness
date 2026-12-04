import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ContentCardFrame, {
	example
} from '../../../src/components/shared-primitives/ContentCardFrame.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ContentCardFrame shows the design example text', () => {
	const { body } = render(ContentCardFrame, { props: example });
	expect(visibleText(body)).toBe('Daniel Fugere Signed in with Google Sign out');
});

test('ContentCardFrame shows other account text it is given', () => {
	const { body } = render(ContentCardFrame, {
		props: { name: 'Ada Lovelace', status: 'Signed in with GitHub', signOutLabel: 'Log out' }
	});
	expect(visibleText(body)).toBe('Ada Lovelace Signed in with GitHub Log out');
});
