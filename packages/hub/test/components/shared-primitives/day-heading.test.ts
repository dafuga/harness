import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DayHeading from '../../../src/components/shared-primitives/DayHeading.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DayHeading shows its design', () => {
	const today = render(DayHeading, { props: { text: 'TODAY' } });
	expect(visibleText(today.body)).toBe('TODAY');

	const monday = render(DayHeading, { props: { text: 'MON 23 NOV' } });
	expect(visibleText(monday.body)).toBe('MON 23 NOV');
});
