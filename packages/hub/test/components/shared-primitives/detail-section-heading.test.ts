import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DetailSectionHeading from '../../../src/components/shared-primitives/DetailSectionHeading.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DetailSectionHeading shows its design', () => {
	const { body } = render(DetailSectionHeading, { props: { label: 'Import' } });
	expect(visibleText(body)).toBe('Import');
	const second = render(DetailSectionHeading, { props: { label: 'Services' } });
	expect(visibleText(second.body)).toBe('Services');
});
