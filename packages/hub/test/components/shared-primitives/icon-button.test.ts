import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import IconButton, { example } from '../../../src/components/shared-primitives/IconButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('IconButton draws no visible text and takes its accessible name from its props', () => {
	const back = render(IconButton, { props: example });
	const forward = render(IconButton, { props: { label: 'Forward' } });
	expect(visibleText(back.body)).toBe('');
	expect(visibleText(forward.body)).toBe('');
	expect(back.body).toContain('aria-label="Back"');
	expect(forward.body).toContain('aria-label="Forward"');
});
