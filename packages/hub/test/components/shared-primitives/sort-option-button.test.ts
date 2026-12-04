import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SortOptionButton from '../../../src/components/shared-primitives/SortOptionButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('SortOptionButton shows its design', () => {
	const first = render(SortOptionButton, { props: { label: 'Soonest first', selected: true } });
	expect(visibleText(first.body)).toBe('Soonest first');
	expect(first.body).toContain('aria-pressed="true"');

	const second = render(SortOptionButton, { props: { label: 'By project', selected: false } });
	expect(visibleText(second.body)).toBe('By project');
	expect(second.body).toContain('aria-pressed="false"');
});
