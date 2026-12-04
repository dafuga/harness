import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SectionHeading from '../../../src/components/shared-primitives/SectionHeading.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('SectionHeading shows the day group it is given', () => {
	const today = render(SectionHeading, { props: { label: 'TODAY' } });
	expect(visibleText(today.body)).toBe('TODAY');

	const later = render(SectionHeading, { props: { label: 'TUE 1 DEC' } });
	expect(visibleText(later.body)).toBe('TUE 1 DEC');
});
