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

test('SectionHeading shows the Area and When group names', () => {
	const area = render(SectionHeading, { props: { label: 'Area' } });
	expect(visibleText(area.body)).toBe('Area');

	const when = render(SectionHeading, { props: { label: 'When' } });
	expect(visibleText(when.body)).toBe('When');
});
