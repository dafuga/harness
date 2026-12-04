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

test('SectionHeading keeps the 17px default when no size is given', () => {
	const { body } = render(SectionHeading, { props: { label: 'People' } });
	expect(body).not.toContain('data-size="large"');
});

test('SectionHeading opts into the 20px takeover heading with size large', () => {
	const { body } = render(SectionHeading, {
		props: { label: 'The agent needs you to enter a password', size: 'large' }
	});
	expect(visibleText(body)).toBe('The agent needs you to enter a password');
	expect(body).toContain('data-size="large"');
});
