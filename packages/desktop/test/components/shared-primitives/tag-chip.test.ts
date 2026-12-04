import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TagChip from '../../../src/components/shared-primitives/TagChip.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TagChip shows its label with two different props', () => {
	const first = render(TagChip, { props: { label: 'movement' } });
	const second = render(TagChip, { props: { label: 'combat' } });
	expect(visibleText(first.body)).toBe('movement');
	expect(visibleText(second.body)).toBe('combat');
});
