import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import LoopStepList, {
	example
} from '../../../src/components/shared-primitives/LoopStepList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('LoopStepList renders the design example rows with their chips', () => {
	const { body } = render(LoopStepList, { props: example });
	expect(visibleText(body)).toBe(
		'Spec: customers can check out spec Failing test recorded first red Repair passes the same test green Audit, tests and screenshots proof'
	);
});

test('LoopStepList renders a different set of caller rows', () => {
	const { body } = render(LoopStepList, {
		props: {
			steps: [
				{ label: 'Fixture step one', status: 'done', tone: 'complete', highlighted: false },
				{ label: 'Fixture step two', status: 'blocked', tone: 'failure', highlighted: true }
			]
		}
	});
	expect(visibleText(body)).toBe('Fixture step one done Fixture step two blocked');
});
