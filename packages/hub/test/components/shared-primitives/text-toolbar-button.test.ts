import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TextToolbarButton from '../../../src/components/shared-primitives/TextToolbarButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TextToolbarButton shows the text it is given', () => {
	const take = render(TextToolbarButton, { props: { label: 'Take over' } });
	expect(visibleText(take.body)).toBe('Take over');

	const end = render(TextToolbarButton, { props: { label: 'End session' } });
	expect(visibleText(end.body)).toBe('End session');
});
