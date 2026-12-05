import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DoneFilterToggle from '../../../src/components/shared-primitives/DoneFilterToggle.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DoneFilterToggle shows the text it is given', () => {
	const first = render(DoneFilterToggle, { props: { text: 'Show done' } });
	expect(visibleText(first.body)).toBe('Show done');

	const second = render(DoneFilterToggle, { props: { text: 'Hide done' } });
	expect(visibleText(second.body)).toBe('Hide done');
});
