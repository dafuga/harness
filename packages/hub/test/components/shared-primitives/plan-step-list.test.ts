import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PlanStepList, {
	example
} from '../../../src/components/shared-primitives/PlanStepList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('PlanStepList shows the rows it is given, from the design and from other caller data', () => {
	const design = render(PlanStepList, { props: example });
	expect(visibleText(design.body)).toBe(
		'Agree the five sections Mockups at four widths Design review'
	);

	const other = render(PlanStepList, {
		props: {
			rows: [
				{ text: 'Fixture step one', done: false },
				{ text: 'Fixture step two', done: true }
			]
		}
	});
	expect(visibleText(other.body)).toBe('Fixture step one Fixture step two');
});
