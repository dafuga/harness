import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ComingSoonButton from '../../../src/components/shared-primitives/ComingSoonButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ComingSoonButton shows the label it is given', () => {
	const first = render(ComingSoonButton, { props: { label: 'Mac app coming soon' } });
	expect(visibleText(first.body)).toBe('Mac app coming soon');

	const second = render(ComingSoonButton, { props: { label: 'Download later' } });
	expect(visibleText(second.body)).toBe('Download later');
});
