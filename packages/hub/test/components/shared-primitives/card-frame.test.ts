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

/** A caller-owned snippet that draws one line of text inside the frame. */
const lineSnippet = (text: string) =>
	createRawSnippet(() => ({ render: () => `<span>${text}</span>` }));

test('CardFrame shows the content its caller passes in, in each tone', () => {
	const first = render(CardFrame, { props: { children: lineSnippet('Needs you 3') } as never });
	expect(visibleText(first.body)).toBe('Needs you 3');

	const second = render(CardFrame, {
		props: { tone: 'error', flush: true, children: lineSnippet('Oldest waiting 40 min') } as never
	});
	expect(visibleText(second.body)).toBe('Oldest waiting 40 min');
});
