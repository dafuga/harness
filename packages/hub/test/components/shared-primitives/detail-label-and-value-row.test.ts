import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DetailLabelAndValueRow from '../../../src/components/shared-primitives/DetailLabelAndValueRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DetailLabelAndValueRow shows the label and value it is given', () => {
	const first = render(DetailLabelAndValueRow, {
		props: { label: 'Broker', value: 'Studio Mac' }
	});
	expect(visibleText(first.body)).toBe('Broker Studio Mac');

	const second = render(DetailLabelAndValueRow, {
		props: { label: 'Source', value: 'Synthetic Import' }
	});
	expect(visibleText(second.body)).toBe('Source Synthetic Import');
});
