import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import StatusChip from '../../../src/components/shared-primitives/StatusChip.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('StatusChip shows the status word it is given', () => {
	const needs = render(StatusChip, { props: { text: 'Needs you' } });
	expect(visibleText(needs.body)).toBe('Needs you');

	const done = render(StatusChip, { props: { text: 'Done' } });
	expect(visibleText(done.body)).toBe('Done');
});
