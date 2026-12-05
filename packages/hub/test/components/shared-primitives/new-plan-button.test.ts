import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NewPlanButton from '../../../src/components/shared-primitives/NewPlanButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('NewPlanButton shows the label it is given', () => {
	const design = render(NewPlanButton, { props: { label: 'New plan' } });
	expect(visibleText(design.body)).toBe('New plan');

	const other = render(NewPlanButton, { props: { label: 'Create plan' } });
	expect(visibleText(other.body)).toBe('Create plan');
});
