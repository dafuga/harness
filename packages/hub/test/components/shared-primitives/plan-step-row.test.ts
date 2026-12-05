import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PlanStepRow, { example } from '../../../src/components/shared-primitives/PlanStepRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PlanStepRow shows the design step name', () => {
	const { body } = render(PlanStepRow, { props: example });
	expect(visibleText(body)).toBe('Agree the five sections');
});

test('PlanStepRow shows a different step name from its props', () => {
	const { body } = render(PlanStepRow, { props: { text: 'Mockups at four widths' } });
	expect(visibleText(body)).toBe('Mockups at four widths');
});
