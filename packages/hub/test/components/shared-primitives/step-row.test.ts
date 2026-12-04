import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StepRow from '../../../src/components/shared-primitives/StepRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('StepRow shows each step title it is given', () => {
	const first = render(StepRow, { props: { rows: ['Read the plan', 'Check the units'] } });
	expect(visibleText(first.body)).toBe('Read the plan Check the units');

	const second = render(StepRow, { props: { rows: ['Publish the page'] } });
	expect(visibleText(second.body)).toBe('Publish the page');
});
