import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import LabeledIconButton from '../../../src/components/shared-primitives/LabeledIconButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('LabeledIconButton shows its design', () => {
	const { body } = render(LabeledIconButton, { props: { label: 'Open viewer' } });
	expect(visibleText(body)).toBe('Open viewer');
});

test('LabeledIconButton shows the label it is given', () => {
	const { body } = render(LabeledIconButton, { props: { label: 'Open replay' } });
	expect(visibleText(body)).toBe('Open replay');
});
