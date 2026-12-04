import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TextInput from '../../../src/components/shared-primitives/TextInput.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TextInput shows no visible text for either prop set', () => {
	const empty = render(TextInput, { props: {} as never });
	const withValue = render(TextInput, { props: { value: 'Example draft' } as never });
	expect(visibleText(empty.body)).toBe('');
	expect(visibleText(withValue.body)).toBe('');
});
