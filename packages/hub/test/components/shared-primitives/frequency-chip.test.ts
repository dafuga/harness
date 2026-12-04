import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import FrequencyChip from '../../../src/components/shared-primitives/FrequencyChip.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('FrequencyChip shows its recurrence label with and without the leading icon', () => {
	const daily = render(FrequencyChip, { props: { label: 'Daily', leadingIcon: true } });
	const oneOff = render(FrequencyChip, { props: { label: 'One-off', leadingIcon: false } });
	expect(visibleText(daily.body)).toBe('Daily');
	expect(visibleText(oneOff.body)).toBe('One-off');
});
