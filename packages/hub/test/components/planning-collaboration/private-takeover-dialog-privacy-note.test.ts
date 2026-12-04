import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PrivateTakeoverDialogPrivacyNote from '../../../src/components/planning-collaboration/PrivateTakeoverDialogPrivacyNote.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PrivateTakeoverDialogPrivacyNote shows its design', () => {
	const { body } = render(PrivateTakeoverDialogPrivacyNote, {
		props: {
			text: 'Nothing you type is recorded or logged; the agent sees only that the step finished.'
		}
	});
	expect(visibleText(body)).toBe(
		'Nothing you type is recorded or logged; the agent sees only that the step finished.'
	);
});

test('PrivateTakeoverDialogPrivacyNote renders the text it is given', () => {
	const { body } = render(PrivateTakeoverDialogPrivacyNote, {
		props: { text: 'Second reassurance line for a different caller.' }
	});
	expect(visibleText(body)).toBe('Second reassurance line for a different caller.');
});
