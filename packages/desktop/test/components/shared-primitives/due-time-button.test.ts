import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DueTimeButton from '../../../src/components/shared-primitives/DueTimeButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DueTimeButton shows its design', () => {
	const { body } = render(DueTimeButton, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
