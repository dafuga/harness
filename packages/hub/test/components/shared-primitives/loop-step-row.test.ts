import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import LoopStepRow from '../../../src/components/shared-primitives/LoopStepRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('LoopStepRow shows its label and status chip', () => {
	const { body } = render(LoopStepRow, {
		props: { label: 'Spec: customers can check out', status: 'spec' }
	});
	expect(visibleText(body)).toBe('Spec: customers can check out spec');
});

test('LoopStepRow shows a different label and status pair', () => {
	const { body } = render(LoopStepRow, {
		props: { label: 'Failing test recorded first', status: 'red' }
	});
	expect(visibleText(body)).toBe('Failing test recorded first red');
});
