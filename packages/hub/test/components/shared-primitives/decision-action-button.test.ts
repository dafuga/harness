import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DecisionActionButton from '../../../src/components/shared-primitives/DecisionActionButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('DecisionActionButton shows its design', () => {
	const first = render(DecisionActionButton, {
		props: { label: 'Approve Sat 09:00' }
	});
	expect(visibleText(first.body)).toBe('Approve Sat 09:00');

	const second = render(DecisionActionButton, {
		props: { label: 'Approve Sun 10:30' }
	});
	expect(visibleText(second.body)).toBe('Approve Sun 10:30');
});
