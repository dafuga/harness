import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CountdownBadge from '../../../src/components/shared-primitives/CountdownBadge.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('CountdownBadge shows the remaining time it is given', () => {
	expect(visibleText(render(CountdownBadge, { props: { text: '45s' } }).body)).toBe('45s');
	expect(visibleText(render(CountdownBadge, { props: { text: '12s' } }).body)).toBe('12s');
});
