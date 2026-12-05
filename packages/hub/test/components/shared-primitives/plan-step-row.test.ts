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
	expect(body).toMatch(/<circle\b[^>]*fill="currentColor"/);
});

test('PlanStepRow shows a hollow marker next to an incomplete step', () => {
	const incomplete = { text: 'Mockups at four widths', done: false };
	const { body } = render(PlanStepRow, { props: incomplete });
	expect(visibleText(body)).toBe('Mockups at four widths');
	expect(body).toMatch(/<circle\b[^>]*fill="none"/);
});
