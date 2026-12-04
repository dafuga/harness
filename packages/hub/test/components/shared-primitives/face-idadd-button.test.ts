import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import FaceIDAddButton from '../../../src/components/shared-primitives/FaceIDAddButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('FaceIDAddButton shows its label for each prop set', () => {
	const first = render(FaceIDAddButton, { props: { label: 'Add with Face ID' } });
	expect(visibleText(first.body)).toBe('Add with Face ID');

	const second = render(FaceIDAddButton, { props: { label: 'Link with Face ID' } });
	expect(visibleText(second.body)).toBe('Link with Face ID');
});
