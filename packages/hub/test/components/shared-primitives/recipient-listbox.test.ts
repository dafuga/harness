import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import RecipientListbox from '../../../src/components/shared-primitives/RecipientListbox.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('RecipientListbox shows its design', () => {
	const { body } = render(RecipientListbox, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
