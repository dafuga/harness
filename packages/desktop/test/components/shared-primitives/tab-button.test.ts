import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TabButton from '../../../src/components/shared-primitives/TabButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TabButton shows its design', () => {
	const { body } = render(TabButton, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
