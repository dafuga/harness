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

	const mixed = render(StepRow, {
		props: {
			rows: [
				'Read the plan',
				{ title: 'Check the units', done: false },
				{ title: 'Publish the page', done: true }
			]
		}
	});
	expect(mixed.body.match(/<circle\b/g)).toHaveLength(3);
	expect(mixed.body.match(/<path\b/g)).toHaveLength(2);
	expect(visibleText(mixed.body)).toBe('Read the plan Check the units Publish the page');
});
