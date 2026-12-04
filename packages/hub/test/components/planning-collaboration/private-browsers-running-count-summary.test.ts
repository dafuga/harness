import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PrivateBrowsersRunningCountSummary from '../../../src/components/planning-collaboration/PrivateBrowsersRunningCountSummary.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PrivateBrowsersRunningCountSummary shows its running count summary', () => {
	const design = render(PrivateBrowsersRunningCountSummary, {
		props: { text: '3 running · hidden on their Macs' }
	});
	expect(visibleText(design.body)).toBe('3 running · hidden on their Macs');

	const other = render(PrivateBrowsersRunningCountSummary, {
		props: { text: '0 running · hidden on their Macs' }
	});
	expect(visibleText(other.body)).toBe('0 running · hidden on their Macs');
});
