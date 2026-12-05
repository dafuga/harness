import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import LetterAvatar from '../../../src/components/shared-primitives/LetterAvatar.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('LetterAvatar shows the project letter it is given', () => {
	const first = render(LetterAvatar, { props: { letter: 'H' } });
	expect(visibleText(first.body)).toBe('H');

	const second = render(LetterAvatar, { props: { letter: 'F' } });
	expect(visibleText(second.body)).toBe('F');
});
