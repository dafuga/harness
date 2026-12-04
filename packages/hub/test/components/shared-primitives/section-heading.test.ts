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

test('SectionHeading shows its label', () => {
	const { body } = render(SectionHeading, { props: { label: 'Login' } });
	expect(visibleText(body)).toBe('Login');
});

test('SectionHeading shows a different label passed as a prop', () => {
	const { body } = render(SectionHeading, { props: { label: 'Billing' } });
	expect(visibleText(body)).toBe('Billing');
});
