import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatusFilterChip from '../../../src/components/shared-primitives/StatusFilterChip.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('StatusFilterChip shows its label and count', () => {
	const { body } = render(StatusFilterChip, { props: { label: 'All', count: '5' } });
	expect(visibleText(body)).toBe('All 5');
});

test('StatusFilterChip shows a different status and count', () => {
	const { body } = render(StatusFilterChip, { props: { label: 'In review', count: '12' } });
	expect(visibleText(body)).toBe('In review 12');
});
