import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TabButton from '../../../src/components/shared-primitives/TabButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TabButton shows its design', () => {
	const first = render(TabButton, { props: { label: 'Preview' } });
	const second = render(TabButton, { props: { label: 'Checkpoints' } });
	expect(visibleText(first.body)).toBe('Preview');
	expect(visibleText(second.body)).toBe('Checkpoints');
});
