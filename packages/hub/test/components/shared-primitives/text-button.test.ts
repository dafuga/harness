import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TextButton, { example } from '../../../src/components/shared-primitives/TextButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TextButton shows the label it is given', () => {
	const design = render(TextButton, { props: example });
	expect(visibleText(design.body)).toBe('Get a new code');
	const other = render(TextButton, { props: { label: 'Request another code' } });
	expect(visibleText(other.body)).toBe('Request another code');
});
