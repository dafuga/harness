import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import OpenPlanButton from '../../../src/components/shared-primitives/OpenPlanButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('OpenPlanButton shows its label for each prop set', () => {
	const first = render(OpenPlanButton, { props: { label: 'Open plan' } });
	expect(first.body).toMatch(/<button\b[^>]*\btype="button"/);
	expect(visibleText(first.body)).toBe('Open plan');

	const second = render(OpenPlanButton, { props: { label: 'Open project plan' } });
	expect(visibleText(second.body)).toBe('Open project plan');
});
