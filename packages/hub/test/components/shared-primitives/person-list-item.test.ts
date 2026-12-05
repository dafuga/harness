import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PersonListItem from '../../../src/components/shared-primitives/PersonListItem.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PersonListItem shows the name, detail and role it is given', () => {
	const first = render(PersonListItem, {
		props: { name: 'Daniel Fugere', detail: 'Signed in with Google', role: 'Owner' }
	});
	expect(visibleText(first.body)).toBe('Daniel Fugere Signed in with Google Owner');

	const second = render(PersonListItem, {
		props: { name: 'Ada Lovelace', detail: 'Invitation pending', role: 'Pending' }
	});
	expect(visibleText(second.body)).toBe('Ada Lovelace Invitation pending Pending');
});
