import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import FrequencyTag from '../../../src/components/shared-primitives/FrequencyTag.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('FrequencyTag shows its label', () => {
	const daily = render(FrequencyTag, { props: { label: 'Daily' } });
	expect(visibleText(daily.body)).toBe('Daily');

	const oneOff = render(FrequencyTag, { props: { label: 'One-off' } });
	expect(visibleText(oneOff.body)).toBe('One-off');
});
