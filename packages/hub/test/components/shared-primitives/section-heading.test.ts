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

test('SectionHeading shows the heading it is given', () => {
	const { body } = render(SectionHeading, { props: { label: 'People' } });
	expect(visibleText(body)).toBe('People');
});

test('SectionHeading shows a different heading from different props', () => {
	const { body } = render(SectionHeading, { props: { label: 'Members' } });
	expect(visibleText(body)).toBe('Members');
});
