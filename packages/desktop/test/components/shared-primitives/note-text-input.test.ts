import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NoteTextInput from '../../../src/components/shared-primitives/NoteTextInput.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('NoteTextInput shows its design', () => {
	const { body } = render(NoteTextInput, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
