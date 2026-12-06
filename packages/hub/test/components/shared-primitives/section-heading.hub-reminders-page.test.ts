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

test('SectionHeading bar shows the Work title and its due count', () => {
	const { body } = render(SectionHeading, {
		props: { label: 'Work', count: '7 · 2 due now', variant: 'bar' }
	});
	expect(visibleText(body)).toBe('Work 7 · 2 due now');
	expect(body).toContain('data-variant="bar"');
});

test('SectionHeading bar shows a different title and count from different props', () => {
	const { body } = render(SectionHeading, {
		props: { label: 'Personal', count: '4', variant: 'bar' }
	});
	expect(visibleText(body)).toBe('Personal 4');
});
