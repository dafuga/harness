import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DeviceLabelAndValuePair from '../../../src/components/shared-primitives/DeviceLabelAndValuePair.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DeviceLabelAndValuePair shows its design', () => {
	const { body } = render(DeviceLabelAndValuePair, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
