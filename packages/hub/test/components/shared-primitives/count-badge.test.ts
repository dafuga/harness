import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CountBadge from '../../../src/components/shared-primitives/CountBadge.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('CountBadge shows a zero count as its visible text', () => {
	const { body } = render(CountBadge, { props: { count: 0 } });
	expect(visibleText(body)).toBe('0');
});

test('CountBadge shows a multi-digit count as its visible text', () => {
	const { body } = render(CountBadge, { props: { count: 12 } });
	expect(visibleText(body)).toBe('12');
});
