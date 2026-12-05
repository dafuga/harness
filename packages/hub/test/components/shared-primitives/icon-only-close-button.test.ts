import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import IconOnlyCloseButton from '../../../src/components/shared-primitives/IconOnlyCloseButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('IconOnlyCloseButton shows its design', () => {
	const first = render(IconOnlyCloseButton, { props: { label: 'Close' } });
	const second = render(IconOnlyCloseButton, { props: { label: 'Dismiss panel' } });
	expect([visibleText(first.body), visibleText(second.body)]).toEqual(['', '']);
});
