import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CardFrame from '../../../src/components/shared-primitives/CardFrame.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** A caller-owned snippet holding the given text. */
const content = (text: string) => createRawSnippet(() => ({ render: () => `<p>${text}</p>` }));

test('CardFrame shows the content its caller passes', () => {
	const first = render(CardFrame, { props: { children: content('Needs you') } });
	expect(visibleText(first.body)).toBe('Needs you');

	const second = render(CardFrame, {
		props: { tone: 'error', flush: true, children: content('Oldest waiting 40 min') }
	});
	expect(visibleText(second.body)).toBe('Oldest waiting 40 min');
});
