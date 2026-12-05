import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SelectFieldButton from '../../../src/components/shared-primitives/SelectFieldButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('SelectFieldButton shows the label it is given', () => {
	const first = render(SelectFieldButton, { props: { label: 'Choose a repository' } });
	expect(visibleText(first.body)).toBe('Choose a repository');

	const second = render(SelectFieldButton, { props: { label: 'Pick a project folder' } });
	expect(visibleText(second.body)).toBe('Pick a project folder');
});
