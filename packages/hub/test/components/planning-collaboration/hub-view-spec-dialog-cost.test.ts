import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubViewSpecDialogCost from '../../../src/components/planning-collaboration/HubViewSpecDialogCost.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubViewSpecDialogCost shows its heading and note from props', () => {
	const design = render(HubViewSpecDialogCost, {
		props: {
			heading: 'Cost',
			note: 'Runs within the free tier at the expected volume of under 200 pushes a day.'
		}
	});
	expect(visibleText(design.body)).toBe(
		'Cost Runs within the free tier at the expected volume of under 200 pushes a day.'
	);

	const other = render(HubViewSpecDialogCost, {
		props: { heading: 'Usage', note: 'Stays under the limit for 50 builds a week.' }
	});
	expect(visibleText(other.body)).toBe('Usage Stays under the limit for 50 builds a week.');
});
