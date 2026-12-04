import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DiscussButton from '../../../src/components/shared-primitives/DiscussButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DiscussButton shows its design', () => {
	const { body } = render(DiscussButton, { props: { label: 'Discuss' } });
	expect(visibleText(body)).toBe('Discuss');
});

test('DiscussButton shows the label it is given', () => {
	const { body } = render(DiscussButton, { props: { label: 'Reply' } });
	expect(visibleText(body)).toBe('Reply');
});
